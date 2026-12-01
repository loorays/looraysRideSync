package com.ridesync.app

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.OpenableColumns
import android.util.Base64
import androidx.core.content.FileProvider
import com.getcapacitor.JSObject
import java.io.File
import java.io.InputStream
import java.security.MessageDigest

data class NativeFitRecord(
    val fileName: String,
    val fileUri: String,
    val fileSize: Int,
    val sha256: String,
    val base64Data: String,
    val source: String
) {
    fun toJSObject(): JSObject {
        return JSObject().apply {
            put("fileName", fileName)
            put("fileUri", fileUri)
            put("fileSize", fileSize)
            put("sha256", sha256)
            put("base64Data", base64Data)
            put("source", source)
        }
    }
}

object ShareIntentHandler {
    private val lock = Any()
    private var pendingPayload: NativeFitRecord? = null

    fun handleIntent(context: Context, intent: Intent?) {
        if (intent == null) return
        val action = intent.action ?: return

        val uri: Uri? = when (action) {
            Intent.ACTION_SEND -> getParcelableUri(intent, Intent.EXTRA_STREAM)
            Intent.ACTION_VIEW -> intent.data
            else -> null
        }

        if (uri == null) return

        try {
            val record = copyUriToPrivateVault(context, uri, "share_intent")
            if (record != null) {
                synchronized(lock) {
                    pendingPayload = record
                }
            }
        } catch (_: Exception) {
            // Ignore malformed external share URIs safely
        }
    }

    fun consumePendingPayload(): NativeFitRecord? {
        synchronized(lock) {
            val item = pendingPayload
            pendingPayload = null
            return item
        }
    }

    fun copyUriToPrivateVault(
        context: Context,
        uri: Uri,
        source: String,
        explicitName: String? = null
    ): NativeFitRecord? {
        val rawName = explicitName ?: resolveDisplayName(context, uri) ?: "ride_${System.currentTimeMillis()}.fit"
        val safeName = sanitizeFileName(rawName)

        val bytes = context.contentResolver.openInputStream(uri)?.use { input ->
            readAllBytes(input)
        } ?: return null

        if (bytes.isEmpty()) return null
        if (!safeName.lowercase().endsWith(".fit") && !hasValidFitSignature(bytes)) {
            return null
        }

        val sha256 = sha256Hex(bytes)
        val vaultDir = File(context.filesDir, "fit_vault").apply {
            if (!exists()) mkdirs()
        }

        val storedFileName = "${sha256.take(12)}_$safeName"
        val targetFile = File(vaultDir, storedFileName)
        if (!targetFile.exists() || targetFile.length() != bytes.size.toLong()) {
            targetFile.writeBytes(bytes)
        }

        val contentUri = FileProvider.getUriForFile(
            context,
            "${context.packageName}.fileprovider",
            targetFile
        )

        val base64Data = Base64.encodeToString(bytes, Base64.NO_WRAP)
        return NativeFitRecord(
            fileName = safeName,
            fileUri = contentUri.toString(),
            fileSize = bytes.size,
            sha256 = sha256,
            base64Data = base64Data,
            source = source
        )
    }

    fun materializeBase64ToVault(
        context: Context,
        fileName: String,
        base64Data: String
    ): Uri? {
        return try {
            val bytes = Base64.decode(base64Data, Base64.DEFAULT)
            if (bytes.isEmpty()) return null
            val safeName = sanitizeFileName(fileName)
            val sha256 = sha256Hex(bytes)
            val vaultDir = File(context.filesDir, "fit_vault").apply {
                if (!exists()) mkdirs()
            }
            val targetFile = File(vaultDir, "${sha256.take(12)}_$safeName")
            if (!targetFile.exists() || targetFile.length() != bytes.size.toLong()) {
                targetFile.writeBytes(bytes)
            }
            FileProvider.getUriForFile(
                context,
                "${context.packageName}.fileprovider",
                targetFile
            )
        } catch (_: Exception) {
            null
        }
    }

    private fun resolveDisplayName(context: Context, uri: Uri): String? {
        if (uri.scheme == "content") {
            try {
                context.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { cursor ->
                    if (cursor.moveToFirst()) {
                        val idx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                        if (idx >= 0) {
                            val name = cursor.getString(idx)
                            if (!name.isNullOrBlank()) return name
                        }
                    }
                }
            } catch (_: Exception) {
                // Fall back to URI path segment
            }
        }
        return uri.lastPathSegment?.substringAfterLast('/')
    }

    private fun sanitizeFileName(name: String): String {
        val cleaned = name.trim().replace(Regex("[^A-Za-z0-9._-]"), "_")
        val base = if (cleaned.isEmpty()) "ride_${System.currentTimeMillis()}.fit" else cleaned
        return if (base.lowercase().endsWith(".fit")) base else "$base.fit"
    }

    private fun hasValidFitSignature(bytes: ByteArray): Boolean {
        if (bytes.size < 12) return false
        return bytes[8] == '.'.code.toByte() &&
            bytes[9] == 'F'.code.toByte() &&
            bytes[10] == 'I'.code.toByte() &&
            bytes[11] == 'T'.code.toByte()
    }

    private fun readAllBytes(input: InputStream): ByteArray {
        return input.readBytes()
    }

    private fun sha256Hex(bytes: ByteArray): String {
        val digest = MessageDigest.getInstance("SHA-256").digest(bytes)
        return digest.joinToString("") { "%02x".format(it) }
    }

    @Suppress("DEPRECATION")
    private fun getParcelableUri(intent: Intent, key: String): Uri? {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            intent.getParcelableExtra(key, Uri::class.java)
        } else {
            intent.getParcelableExtra(key)
        }
    }
}
