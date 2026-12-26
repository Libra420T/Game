package com.libra420t.palmcoast

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

class OtaUpdateManagerTest {

    @Test
    fun parseAndCompare_detectsNewerHttpsRelease() {
        val json = """
            {
              "versionCode": 105,
              "versionName": "1.0.5",
              "apkUrl": "https://github.com/Libra420T/Game/releases/download/v1.0.5/palm-coast-v1.0.5-signed.apk",
              "sha256": "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
              "releaseNotes": "Added Penthouse & Drift Physics",
              "sizeBytes": 4200000
            }
        """.trimIndent()

        val result = OtaManifestParser.parseAndCompare(json, currentVersionCode = 104)
        assertTrue(result.ok)
        assertTrue(result.updateAvailable)
        assertNotNull(result.manifest)
        assertEquals(105, result.manifest?.versionCode)
        assertEquals("1.0.5", result.manifest?.versionName)

        val sameResult = OtaManifestParser.parseAndCompare(json, currentVersionCode = 105)
        assertTrue(sameResult.ok)
        assertFalse(sameResult.updateAvailable)
    }

    @Test
    fun parseAndCompare_rejectsInsecureHttpApkUrl() {
        val json = """
            {
              "versionCode": 110,
              "versionName": "1.1.0",
              "apkUrl": "http://example.com/insecure.apk"
            }
        """.trimIndent()

        val result = OtaManifestParser.parseAndCompare(json, currentVersionCode = 100)
        assertFalse(result.ok)
        assertFalse(result.updateAvailable)
    }

    @Test
    fun verifySha256_validatesTempFileDigest() {
        val temp = File.createTempFile("ota-test", ".bin")
        try {
            temp.writeText("palm-coast-ota-payload")
            val digest = OtaManifestParser.computeSha256(temp)
            assertEquals(64, digest.length)
            assertTrue(OtaManifestParser.verifySha256(temp, digest.uppercase()))
            assertFalse(OtaManifestParser.verifySha256(temp, "0".repeat(64)))
        } finally {
            temp.delete()
        }
    }
}
