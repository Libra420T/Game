package com.libra420t.palmcoast

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.content.FileProvider
import org.json.JSONObject
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.net.URL
import java.security.MessageDigest
import javax.net.ssl.HttpsURLConnection

data class OtaManifest(
    val versionCode: Int,
    val versionName: String,
    val apkUrl: String,
    val sha256: String,
    val releaseNotes: String,
    val sizeBytes: Long
)

data class OtaCheckResult(
    val ok: Boolean,
    val updateAvailable: Boolean,
    val manifest: OtaManifest? = null,
    val error: String? = null
)

object OtaManifestParser {
    fun parseAndCompare(rawJson: String, currentVersionCode: Int): OtaCheckResult {
        return try {
            val obj = JSONObject(rawJson)
            val remoteCode = obj.optInt("versionCode", -1)
            val versionName = obj.optString("versionName", "").trim()
            val apkUrl = obj.optString("apkUrl", "").trim()
            val sha256 = obj.optString("sha256", "").trim().lowercase()
            val notes = obj.optString("releaseNotes", "Bug fixes and improvements.")
            val sizeBytes = obj.optLong("sizeBytes", 0L)

            if (remoteCode <= 0 || versionName.isEmpty() || !apkUrl.startsWith("https://")) {
                OtaCheckResult(
                    ok = false,
                    updateAvailable = false,
                    error = "Invalid OTA manifest format."
                )
            } else {
                val manifest = OtaManifest(
                    versionCode = remoteCode,
                    versionName = versionName,
                    apkUrl = apkUrl,
                    sha256 = sha256,
                    releaseNotes = notes,
                    sizeBytes = sizeBytes
                )
                OtaCheckResult(
                    ok = true,
                    updateAvailable = remoteCode > currentVersionCode,
                    manifest = manifest
                )
            }
        } catch (ex: Exception) {
            OtaCheckResult(
                ok = false,
                updateAvailable = false,
                error = ex.message ?: "Failed to parse OTA manifest."
            )
        }
    }

    fun computeSha256(file: File): String {
        val digest = MessageDigest.getInstance("SHA-256")
        FileInputStream(file).use { input ->
            val buf = ByteArray(8192)
            var read = input.read(buf)
            while (read > 0) {
                digest.update(buf, 0, read)
                read = input.read(buf)
            }
        }
        return digest.digest().joinToString("") { "%02x".format(it) }
    }

    fun verifySha256(file: File, expectedHex: String): Boolean {
        val cleanExpected = expectedHex.trim().lowercase()
        if (cleanExpected.length != 64) return false
        return computeSha256(file) == cleanExpected
    }
}

class OtaUpdateManager(private val context: Context) {

    fun checkForUpdateAsync(
        manifestUrl: String,
        currentVersionCode: Int,
        callback: (OtaCheckResult) -> Unit
    ) {
        Thread {
            if (!manifestUrl.startsWith("https://")) {
                callback(OtaCheckResult(ok = false, updateAvailable = false, error = "HTTPS required."))
                return@Thread
            }
            var conn: HttpsURLConnection? = null
            try {
                val url = URL("$manifestUrl?t=${System.currentTimeMillis()}")
                conn = (url.openConnection() as HttpsURLConnection).apply {
                    connectTimeout = 8000
                    readTimeout = 8000
                    requestMethod = "GET"
                    setRequestProperty("Accept", "application/json")
                }
                val code = conn.responseCode
                if (code !in 200..299) {
                    callback(OtaCheckResult(ok = false, updateAvailable = false, error = "HTTP $code"))
                    return@Thread
                }
                val raw = conn.inputStream.bufferedReader().use { it.readText() }
                callback(OtaManifestParser.parseAndCompare(raw, currentVersionCode))
            } catch (ex: Exception) {
                callback(
                    OtaCheckResult(
                        ok = false,
                        updateAvailable = false,
                        error = ex.message ?: "Network error"
                    )
                )
            } finally {
                conn?.disconnect()
            }
        }.start()
    }

    fun downloadAndInstallAsync(
        apkUrl: String,
        expectedSha256: String,
        onProgress: (Int, String) -> Unit,
        onError: (String) -> Unit
    ) {
        Thread {
            if (!apkUrl.startsWith("https://")) {
                onError("Refused non-HTTPS APK URL.")
                return@Thread
            }
            val otaDir = File(context.cacheDir, "ota").apply { mkdirs() }
            val apkFile = File(otaDir, "palm-coast-update.apk")
            if (apkFile.exists()) apkFile.delete()

            var conn: HttpsURLConnection? = null
            try {
                onProgress(2, "Connecting to release server...")
                conn = openHttpsWithRedirects(URL(apkUrl), 4)
                val total = conn.contentLengthLong.coerceAtLeast(1L)
                var downloaded = 0L

                conn.inputStream.use { input ->
                    FileOutputStream(apkFile).use { output ->
                        val buf = ByteArray(16384)
                        var read = input.read(buf)
                        while (read > 0) {
                            output.write(buf, 0, read)
                            downloaded += read
                            val pct = ((downloaded * 90) / total).toInt().coerceIn(5, 92)
                            onProgress(pct, "Downloading signed APK... $pct%")
                            read = input.read(buf)
                        }
                    }
                }

                onProgress(95, "Verifying SHA-256 signature...")
                if (expectedSha256.isNotBlank() && !OtaManifestParser.verifySha256(apkFile, expectedSha256)) {
                    apkFile.delete()
                    onError("SHA-256 verification failed. Update aborted for safety.")
                    return@Thread
                }

                onProgress(100, "Verified! Launching Android installer...")
                launchInstaller(apkFile)
            } catch (ex: Exception) {
                apkFile.delete()
                onError(ex.message ?: "Download failed.")
            } finally {
                conn?.disconnect()
            }
        }.start()
    }

    private fun openHttpsWithRedirects(startUrl: URL, maxRedirects: Int): HttpsURLConnection {
        var current = startUrl
        for (i in 0..maxRedirects) {
            if (current.protocol != "https") {
                throw SecurityException("Redirected to insecure protocol: ${current.protocol}")
            }
            val conn = (current.openConnection() as HttpsURLConnection).apply {
                instanceFollowRedirects = false
                connectTimeout = 12000
                readTimeout = 20000
                requestMethod = "GET"
            }
            val code = conn.responseCode
            if (code in 300..399) {
                val loc = conn.getHeaderField("Location")
                conn.disconnect()
                if (loc.isNullOrBlank()) throw IllegalStateException("Redirect without Location")
                current = URL(current, loc)
                continue
            }
            if (code !in 200..299) {
                conn.disconnect()
                throw IllegalStateException("HTTP $code downloading APK")
            }
            return conn
        }
        throw IllegalStateException("Too many redirects")
    }

    private fun launchInstaller(apkFile: File) {
        if (!context.packageManager.canRequestPackageInstalls()) {
            val settingsIntent = Intent(
                Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                Uri.parse("package:${context.packageName}")
            ).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            context.startActivity(settingsIntent)
            return
        }

        val uri = FileProvider.getUriForFile(
            context,
            "${context.packageName}.fileprovider",
            apkFile
        )
        val installIntent = Intent(Intent.ACTION_VIEW).apply {
            setDataAndType(uri, "application/vnd.android.package-archive")
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        context.startActivity(installIntent)
    }
}
