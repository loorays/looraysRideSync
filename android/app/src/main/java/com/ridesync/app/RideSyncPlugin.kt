package com.ridesync.app

import android.app.Activity
import android.content.Intent
import android.net.Uri
import androidx.activity.result.ActivityResult
import androidx.documentfile.provider.DocumentFile
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.ActivityCallback
import com.getcapacitor.annotation.CapacitorPlugin

@CapacitorPlugin(name = "RideSyncNative")
class RideSyncPlugin : Plugin() {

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
