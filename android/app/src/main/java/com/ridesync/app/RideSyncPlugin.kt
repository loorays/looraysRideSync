package com.ridesync.app

import android.Manifest
import android.app.Activity
import android.content.ClipData
import android.content.ContentValues
import android.content.Intent
import android.content.pm.PackageManager
import android.media.MediaScannerConnection
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import android.util.Base64
import androidx.activity.result.ActivityResult
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.documentfile.provider.DocumentFile
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.ActivityCallback
import com.getcapacitor.annotation.CapacitorPlugin
import java.io.File

@CapacitorPlugin(name = "RideSyncNative")
class RideSyncPlugin : Plugin() {

    private var pendingCreateImageBytes: ByteArray? = null

    @PluginMethod
    fun checkPendingShareIntent(call: PluginCall) {
        val pending = ShareIntentHandler.consumePendingPayload()
        val result = JSObject()
        if (pending != null) {
            result.put("hasFile", true)
            result.put("file", pending.toJSObject())
        } else {
            result.put("hasFile", false)
        }
        call.resolve(result)
    }

    @PluginMethod
    fun pickAndCopyFitFile(call: PluginCall) {
        val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
            addCategory(Intent.CATEGORY_OPENABLE)
            type = "*/*"
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        startActivityForResult(call, intent, "handlePickFileResult")
    }

    @ActivityCallback
    private fun handlePickFileResult(call: PluginCall?, result: ActivityResult) {
        if (call == null) return
        if (result.resultCode != Activity.RESULT_OK || result.data?.data == null) {
            call.resolve(JSObject().put("cancelled", true))
            return
        }

        val uri = result.data!!.data!!
        val copied = ShareIntentHandler.copyUriToPrivateVault(context, uri, "local_picker")
        if (copied == null) {
            call.reject("Invalid or unreadable .fit file")
            return
        }

        call.resolve(
            JSObject().apply {
                put("cancelled", false)
                put("file", copied.toJSObject())
            }
        )
    }

    @PluginMethod
    fun authorizeAndScanFolder(call: PluginCall) {
        val intent = Intent(Intent.ACTION_OPEN_DOCUMENT_TREE).apply {
            addFlags(
                Intent.FLAG_GRANT_READ_URI_PERMISSION or
                    Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION
            )
        }
        startActivityForResult(call, intent, "handleFolderTreeResult")
    }

    @ActivityCallback
    private fun handleFolderTreeResult(call: PluginCall?, result: ActivityResult) {
        if (call == null) return
        val treeUri = result.data?.data
        if (result.resultCode != Activity.RESULT_OK || treeUri == null) {
            call.resolve(JSObject().put("cancelled", true))
            return
        }

        try {
            val takeFlags = result.data!!.flags and
                (Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION)
            context.contentResolver.takePersistableUriPermission(
                treeUri,
                if (takeFlags != 0) takeFlags else Intent.FLAG_GRANT_READ_URI_PERMISSION
            )
        } catch (_: SecurityException) {
            // Continue if provider doesn't allow persistable permission
        }

        val scanResult = scanTreeUri(treeUri)
        call.resolve(
            JSObject().apply {
                put("cancelled", false)
                put("result", scanResult)
            }
        )
    }

    @PluginMethod
    fun scanAuthorizedFolder(call: PluginCall) {
        val folderUriStr = call.getString("folderUri")
        if (folderUriStr.isNullOrBlank()) {
            call.reject("Missing folderUri")
            return
        }

        val treeUri = Uri.parse(folderUriStr)
        val scanResult = scanTreeUri(treeUri)
        call.resolve(
            JSObject().apply {
                put("files", scanResult.getJSONArray("files"))
            }
        )
    }

    @PluginMethod
    fun openStravaUpload(call: PluginCall) {
        var fileUri = call.getString("fileUri")
        val fileName = call.getString("fileName") ?: "ride.fit"
        val mimeType = call.getString("mimeType") ?: "application/octet-stream"
        val base64Fallback = call.getString("base64Data")

        val hasReadableUri = !fileUri.isNullOrBlank() && try {
            context.contentResolver.openInputStream(Uri.parse(fileUri))?.use { true } ?: false
        } catch (_: Exception) {
            false
        }

        if (!hasReadableUri && !base64Fallback.isNullOrBlank()) {
            val materialized = ShareIntentHandler.materializeBase64ToVault(
                context = context,
                fileName = fileName,
                base64Data = base64Fallback
            )
            if (materialized != null) {
                fileUri = materialized.toString()
            }
        }

        if (fileUri.isNullOrBlank()) {
            call.resolve(
                JSObject().apply {
                    put("outcome", "incompatible")
                    put("message", "Missing FIT file URI")
                }
            )
            return
        }

        val intent = Intent(context, RideSyncWebView::class.java).apply {
            putExtra(RideSyncWebView.EXTRA_FILE_URI, fileUri)
            putExtra(RideSyncWebView.EXTRA_FILE_NAME, fileName)
            putExtra(RideSyncWebView.EXTRA_MIME_TYPE, mimeType)
        }
        startActivityForResult(call, intent, "handleStravaWebResult")
    }

    @ActivityCallback
    private fun handleStravaWebResult(call: PluginCall?, result: ActivityResult) {
        if (call == null) return
        val outcome = result.data?.getStringExtra(RideSyncWebView.EXTRA_OUTCOME) ?: "cancelled"
        val message = result.data?.getStringExtra(RideSyncWebView.EXTRA_MESSAGE)
        call.resolve(
            JSObject().apply {
                put("outcome", outcome)
                if (!message.isNullOrBlank()) {
                    put("message", message)
                }
            }
        )
    }

    @PluginMethod
    fun saveImageToGallery(call: PluginCall) {
        val rawBase64 = call.getString("base64Data")
        if (rawBase64.isNullOrBlank()) {
            call.reject("Missing base64Data")
            return
        }

        val safeName = sanitizePngFileName(call.getString("fileName"))
        val bytes = try {
            decodeBase64Payload(rawBase64)
        } catch (e: Exception) {
            call.reject("Invalid base64 image data: ${e.message}")
            return
        }

        if (bytes.isEmpty()) {
            call.reject("Empty image data")
            return
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            Thread {
                try {
                    val resolver = context.contentResolver
                    val values = ContentValues().apply {
                        put(MediaStore.Images.Media.DISPLAY_NAME, safeName)
                        put(MediaStore.Images.Media.MIME_TYPE, "image/png")
                        put(
                            MediaStore.Images.Media.RELATIVE_PATH,
                            "${Environment.DIRECTORY_PICTURES}/RideSync"
                        )
                        put(MediaStore.Images.Media.IS_PENDING, 1)
                    }
                    val uri = resolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values)
                        ?: throw IllegalStateException("Failed to create MediaStore entry")

                    try {
                        resolver.openOutputStream(uri)?.use { out ->
                            out.write(bytes)
                            out.flush()
                        } ?: throw IllegalStateException("Unable to open image output stream")

                        values.clear()
                        values.put(MediaStore.Images.Media.IS_PENDING, 0)
                        resolver.update(uri, values, null, null)
                    } catch (writeErr: Exception) {
                        try {
                            resolver.delete(uri, null, null)
                        } catch (_: Exception) {
                        }
                        throw writeErr
                    }

                    call.resolve(
                        JSObject().apply {
                            put("saved", true)
                            put("uri", uri.toString())
                            put("fileName", safeName)
                        }
                    )
                } catch (e: Exception) {
                    call.reject("Failed to save image to gallery: ${e.message}")
                }
            }.start()
            return
        }

        val hasLegacyWrite = ContextCompat.checkSelfPermission(
            context,
            Manifest.permission.WRITE_EXTERNAL_STORAGE
        ) == PackageManager.PERMISSION_GRANTED

        if (hasLegacyWrite) {
            Thread {
                try {
                    @Suppress("DEPRECATION")
                    val picturesDir =
                        Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_PICTURES)
                    val appDir = File(picturesDir, "RideSync").apply {
                        if (!exists()) mkdirs()
                    }
                    val outFile = File(appDir, safeName)
                    outFile.writeBytes(bytes)
                    MediaScannerConnection.scanFile(
                        context,
                        arrayOf(outFile.absolutePath),
                        arrayOf("image/png"),
                        null
                    )
                    call.resolve(
                        JSObject().apply {
                            put("saved", true)
                            put("uri", Uri.fromFile(outFile).toString())
                            put("fileName", safeName)
                        }
                    )
                } catch (e: Exception) {
                    call.reject("Failed to save image: ${e.message}")
                }
            }.start()
        } else {
            pendingCreateImageBytes = bytes
            val intent = Intent(Intent.ACTION_CREATE_DOCUMENT).apply {
                addCategory(Intent.CATEGORY_OPENABLE)
                type = "image/png"
                putExtra(Intent.EXTRA_TITLE, safeName)
            }
            startActivityForResult(call, intent, "handleCreateImageResult")
        }
    }

    @ActivityCallback
    private fun handleCreateImageResult(call: PluginCall?, result: ActivityResult) {
        val bytes = pendingCreateImageBytes
        pendingCreateImageBytes = null
        if (call == null) return

        val uri = result.data?.data
        if (result.resultCode != Activity.RESULT_OK || uri == null || bytes == null) {
            call.resolve(
                JSObject().apply {
                    put("saved", false)
                    put("cancelled", true)
                }
            )
            return
        }

        Thread {
            try {
                context.contentResolver.openOutputStream(uri)?.use { out ->
                    out.write(bytes)
                    out.flush()
                } ?: throw IllegalStateException("Unable to open target file")

                call.resolve(
                    JSObject().apply {
                        put("saved", true)
                        put("uri", uri.toString())
                    }
                )
            } catch (e: Exception) {
                call.reject("Failed to save image: ${e.message}")
            }
        }.start()
    }

    @PluginMethod
    fun shareImage(call: PluginCall) {
        val rawBase64 = call.getString("base64Data")
        if (rawBase64.isNullOrBlank()) {
            call.reject("Missing base64Data")
            return
        }

        val safeName = sanitizePngFileName(call.getString("fileName"))
        val title = call.getString("title") ?: safeName
        val bytes = try {
            decodeBase64Payload(rawBase64)
        } catch (e: Exception) {
            call.reject("Invalid base64 image data: ${e.message}")
            return
        }

        if (bytes.isEmpty()) {
            call.reject("Empty image data")
            return
        }

        Thread {
            try {
                val shareDir = File(context.cacheDir, "shared_posters").apply {
                    if (!exists()) mkdirs()
                }
                val cutoffMs = System.currentTimeMillis() - 3600_000L
                shareDir.listFiles()?.forEach { f ->
                    if (f.lastModified() < cutoffMs) {
                        f.delete()
                    }
                }

                val outFile = File(shareDir, safeName)
                outFile.writeBytes(bytes)

                val contentUri = FileProvider.getUriForFile(
                    context,
                    "${context.packageName}.fileprovider",
                    outFile
                )

                val shareIntent = Intent(Intent.ACTION_SEND).apply {
                    type = "image/png"
                    putExtra(Intent.EXTRA_STREAM, contentUri)
                    putExtra(Intent.EXTRA_SUBJECT, title)
                    clipData = ClipData.newUri(context.contentResolver, safeName, contentUri)
                    addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                }

                val chooser = Intent.createChooser(shareIntent, title).apply {
                    addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                }

                val hostActivity = activity
                if (hostActivity != null) {
                    hostActivity.runOnUiThread {
                        try {
                            hostActivity.startActivity(chooser)
                            call.resolve(JSObject().put("shared", true))
                        } catch (e: Exception) {
                            call.reject("Unable to launch share sheet: ${e.message}")
                        }
                    }
                } else {
                    chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                    context.startActivity(chooser)
                    call.resolve(JSObject().put("shared", true))
                }
            } catch (e: Exception) {
                call.reject("Failed to share image: ${e.message}")
            }
        }.start()
    }

    @PluginMethod
    fun setStatusBarHidden(call: PluginCall) {
        val hidden = call.getBoolean("hidden", false) ?: false
        val hostActivity = activity
        if (hostActivity == null) {
            call.resolve(JSObject().put("hidden", false))
            return
        }
        hostActivity.runOnUiThread {
            try {
                if (hostActivity is MainActivity) {
                    hostActivity.setStatusBarHiddenLocked(hidden)
                } else {
                    val window = hostActivity.window
                    val controller = WindowCompat.getInsetsController(window, window.decorView)
                    if (hidden) {
                        controller.systemBarsBehavior =
                            WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
                        controller.hide(WindowInsetsCompat.Type.statusBars())
                    } else {
                        controller.show(WindowInsetsCompat.Type.statusBars())
                    }
                }
                call.resolve(JSObject().put("hidden", hidden))
            } catch (e: Exception) {
                call.resolve(JSObject().put("hidden", false))
            }
        }
    }

    private fun decodeBase64Payload(raw: String): ByteArray {
        val pure = raw.substringAfter("base64,", raw)
        return Base64.decode(pure, Base64.DEFAULT)
    }

    private fun sanitizePngFileName(rawName: String?): String {
        val cleaned = (rawName ?: "").trim().replace(Regex("[^A-Za-z0-9._-]"), "_")
        val base = if (cleaned.isEmpty()) "ridesync_${System.currentTimeMillis()}.png" else cleaned
        return if (base.lowercase().endsWith(".png")) base else "$base.png"
    }

    private fun scanTreeUri(treeUri: Uri): JSObject {
        val docTree = DocumentFile.fromTreeUri(context, treeUri)
        val folderLabel = docTree?.name ?: treeUri.lastPathSegment ?: "Folder"
        val filesArray = JSArray()

        val children = docTree?.listFiles()
            ?.filter { it.isFile && (it.name?.lowercase()?.endsWith(".fit") == true) }
            ?.sortedByDescending { it.lastModified() }
            ?: emptyList()

        for (doc in children) {
            val copied = ShareIntentHandler.copyUriToPrivateVault(
                context = context,
                uri = doc.uri,
                source = "folder_scan",
                explicitName = doc.name
            )
            if (copied != null) {
                filesArray.put(copied.toJSObject())
            }
        }

        return JSObject().apply {
            put("folderLabel", folderLabel)
            put("folderUri", treeUri.toString())
            put("files", filesArray)
        }
    }
}
