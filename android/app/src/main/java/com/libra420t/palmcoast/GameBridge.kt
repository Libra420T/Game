package com.libra420t.palmcoast

import android.app.ActivityManager
import android.content.Context
import android.os.Build
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.webkit.JavascriptInterface
import android.webkit.WebView
import org.json.JSONObject

class GameBridge(
    private val context: Context,
    private val webView: WebView,
    private val otaManager: OtaUpdateManager
) {
    private val prefs = context.getSharedPreferences("palm_coast_prefs", Context.MODE_PRIVATE)

    @JavascriptInterface
    fun getAppInfo(): String {
        return JSONObject().apply {
            put("platform", "android")
            put("versionCode", BuildConfig.VERSION_CODE)
            put("versionName", BuildConfig.VERSION_NAME)
            put("packageName", context.packageName)
            put("otaSupported", true)
            put("manifestUrl", BuildConfig.OTA_MANIFEST_URL)
        }.toString()
    }

    @JavascriptInterface
    fun getDeviceHardwareInfo(): String {
        val am = context.getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager
        val memInfo = ActivityManager.MemoryInfo()
        am?.getMemoryInfo(memInfo)
        val totalRamMb = if (memInfo.totalMem > 0) (memInfo.totalMem / (1024L * 1024L)).toInt() else 4096
        val isLowRam = am?.isLowRamDevice ?: false
        val cores = Runtime.getRuntime().availableProcessors().coerceAtLeast(1)

        return JSONObject().apply {
            put("platform", "android")
            put("cpuCores", cores)
            put("totalRamMb", totalRamMb)
            put("isLowRamDevice", isLowRam)
            put("sdkInt", Build.VERSION.SDK_INT)
            put("model", "${Build.MANUFACTURER} ${Build.MODEL}".trim())
        }.toString()
    }

    @JavascriptInterface
    fun saveGame(json: String) {
        prefs.edit().putString("save_v1", json).apply()
    }

    @JavascriptInterface
    fun loadGame(): String {
        return prefs.getString("save_v1", "") ?: ""
    }

    @JavascriptInterface
    fun clearSave() {
        prefs.edit().remove("save_v1").apply()
    }

    @JavascriptInterface
    fun haptic(kind: String) {
        val ms = when (kind) {
            "heavy" -> 38L
            "medium" -> 22L
            "success" -> 26L
            else -> 12L
        }
        val amp = when (kind) {
            "heavy" -> 210
            "medium" -> 150
            "success" -> 165
            else -> 95
        }
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                val vm = context.getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as? VibratorManager
                vm?.defaultVibrator?.vibrate(VibrationEffect.createOneShot(ms, amp))
            } else {
                @Suppress("DEPRECATION")
                val v = context.getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator
                v?.vibrate(VibrationEffect.createOneShot(ms, amp))
            }
        } catch (_: Exception) {
            // Ignore devices without vibrator hardware
        }
    }

    @JavascriptInterface
    fun checkForUpdate() {
        otaManager.checkForUpdateAsync(BuildConfig.OTA_MANIFEST_URL, BuildConfig.VERSION_CODE) { res ->
            val json = JSONObject().apply {
                put("ok", res.ok)
                put("currentVersionCode", BuildConfig.VERSION_CODE)
                put("currentVersionName", BuildConfig.VERSION_NAME)
                put("updateAvailable", res.updateAvailable)
                res.error?.let { put("error", it) }
                res.manifest?.let { m ->
                    put("manifest", JSONObject().apply {
                        put("versionCode", m.versionCode)
                        put("versionName", m.versionName)
                        put("apkUrl", m.apkUrl)
                        put("sha256", m.sha256)
                        put("releaseNotes", m.releaseNotes)
                        put("sizeBytes", m.sizeBytes)
                    })
                }
            }.toString()
            webView.post {
                webView.evaluateJavascript("window.__onOtaCheckResult && window.__onOtaCheckResult($json);", null)
            }
        }
    }

    @JavascriptInterface
    fun downloadAndInstallUpdate(apkUrl: String, expectedSha256: String, versionName: String) {
        otaManager.downloadAndInstallAsync(
            apkUrl = apkUrl,
            expectedSha256 = expectedSha256,
            onProgress = { pct, msg ->
                val safeMsg = JSONObject.quote(msg)
                webView.post {
                    webView.evaluateJavascript("window.__onOtaProgress && window.__onOtaProgress($pct, $safeMsg);", null)
                }
            },
            onError = { err ->
                val safeErr = JSONObject.quote("Update failed ($versionName): $err")
                webView.post {
                    webView.evaluateJavascript("window.__onOtaProgress && window.__onOtaProgress(0, $safeErr);", null)
                }
            }
        )
    }
}
