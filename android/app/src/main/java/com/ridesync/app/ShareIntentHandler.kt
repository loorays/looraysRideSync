package com.ridesync.app

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.provider.OpenableColumns
import android.util.Base64
import androidx.core.content.FileProvider
import com.getcapacitor.JSObject
import java.io.File
import java.io.FileOutputStream
import java.security.MessageDigest

/**
 * Handles Android System Share Intents (ACTION_SEND / ACTION_VIEW) and SAF URIs.
 * Copies incoming FIT files untouched into app private storage (`filesDir/fit_vault/`)
 * and calculates SHA-256 hashes for deduplication.
 */
object ShareIntentHandler {

    private var pendingSharePayload: JSObject? = null

    fun handleIntent(context: Context, intent: Intent?): Boolean {
        if (intent == null) return false
        val action = intent.action ?: return false

        val uri: Uri? = when (action) {
            Intent.ACTION_SEND -> {
                @Suppress("DEPRECATION")
                intent.getParcelableExtra(Intent.EXTRA_STREAM)
            }
            Intent.ACTION_SEND_MULTIPLE -> {
                @Suppress("DEPRECATION")
                intent.getParcelableArrayListExtra<Uri>(Intent.EXTRA_STREAM)?.firstOrNull()
            }
            Intent.ACTION_VIEW -> intent.data
            else -> null
        }

        if (uri == null) return false

        val payload = copyUriToPrivateVault(context, uri, "share_intent") ?: return false
        pendingSharePayload = payload
        return true
    }

    fun consumePendingPayload(): JSObject? {
        val current = pendingSharePayload
        pendingSharePayload = null
        return current
    }

    fun copyUriToPrivateVault(context: Context, sourceUri: Uri, sourceTag: String): JSObject? {
        val resolver = context.contentResolver
        val rawBytes = resolver.openInputStream(sourceUri)?.use { it.readBytes() } ?: return null
        if (rawBytes.isEmpty()) return null

        val originalName = queryDisplayName(context, sourceUri) ?: "activity_${System.currentTimeMillis()}.fit"
        val hasFitMagic = rawBytes.size >= 14 &&
            rawBytes[8] == '.'.code.toByte() &&
            rawBytes[9] == 'F'.code.toByte() &&
            rawBytes[10] == 'I'.code.toByte() &&
            rawBytes[11] == 'T'.code.toByte()

        if (!originalName.lowercase().endsWith(".fit") && !hasFitMagic) {
            return null
        }

        val sha256 = sha256Hex(rawBytes)
        val vaultDir = File(context.filesDir, "fit_vault").apply { mkdirs() }
        val safeName = originalName.replace(Regex("[^A-Za-z0-9._-]"), "_")
        val destFile = File(vaultDir, "${sha256.take(12)}_$safeName")

        if (!destFile.exists()) {
            FileOutputStream(destFile).use { fos ->
                fos.write(rawBytes)
            }
        }

        val contentUri = FileProvider.getUriForFile(
            context,
            "${context.packageName}.fileprovider",
            destFile
        )

        val base64 = Base64.encodeToString(rawBytes, Base64.NO_WRAP)

        return JSObject().apply {
            put("fileName", originalName)
            put("fileUri", contentUri.toString())
            put("fileSize", rawBytes.size)
            put("sha256", sha256)
            put("base64Data", base64)
            put("source", sourceTag)
        }
    }

    private fun queryDisplayName(context: Context, uri: Uri): String? {
        var name: String? = null
        context.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)
            ?.use { cursor ->
                if (cursor.moveToFirst()) {
                    val idx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                    if (idx >= 0) name = cursor.getString(idx)
                }
            }
        return name
    }

    private fun sha256Hex(bytes: ByteArray): String {
        val digest = MessageDigest.getInstance("SHA-256").digest(bytes)
        return digest.joinToString("") { "%02x".format(it) }
    }
}
