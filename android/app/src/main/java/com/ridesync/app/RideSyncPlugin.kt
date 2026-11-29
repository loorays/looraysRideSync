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
        val payload = ShareIntentHandler.consumePendingPayload()
        val result = JSObject().apply {
            put("hasFile", payload != null)
            if (payload != null) {
                put("file", payload)
            }
        }
        call.resolve(result)
    }

    @PluginMethod
    fun pickAndCopyFitFile(call: PluginCall) {
        val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
            addCategory(Intent.CATEGORY_OPENABLE)
            type = "*/*"
        }
        startActivityForResult(call, intent, "handlePickFitResult")
    }

    @ActivityCallback
    private fun handlePickFitResult(call: PluginCall?, result: ActivityResult) {
        if (call == null) return
        if (result.resultCode != Activity.RESULT_OK) {
            call.resolve(JSObject().put("cancelled", true))
            return
        }
        val uri: Uri? = result.data?.data
        if (uri == null) {
            call.resolve(JSObject().put("cancelled", true))
            return
        }

        val payload = ShareIntentHandler.copyUriToPrivateVault(context, uri, "local_picker")
        if (payload == null) {
            call.reject("所选文件不是有效的 .fit 文件")
            return
        }

        call.resolve(JSObject().apply {
            put("cancelled", false)
            put("file", payload)
        })
    }

    @PluginMethod
    fun authorizeAndScanFolder(call: PluginCall) {
        val intent = Intent(Intent.ACTION_OPEN_DOCUMENT_TREE).apply {
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            addFlags(Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION)
        }
        startActivityForResult(call, intent, "handleFolderAuthResult")
    }

    @ActivityCallback
    private fun handleFolderAuthResult(call: PluginCall?, result: ActivityResult) {
        if (call == null) return
        if (result.resultCode != Activity.RESULT_OK) {
            call.resolve(JSObject().put("cancelled", true))
            return
        }
        val treeUri = result.data?.data
        if (treeUri == null) {
            call.resolve(JSObject().put("cancelled", true))
            return
        }

        try {
            context.contentResolver.takePersistableUriPermission(
                treeUri,
                Intent.FLAG_GRANT_READ_URI_PERMISSION
            )
        } catch (_: SecurityException) {
            // Continue with session permission if persistable grant is restricted
        }

        val docTree = DocumentFile.fromTreeUri(context, treeUri)
        val filesArray = collectFitFilesFromTree(docTree)

        val folderResult = JSObject().apply {
            put("folderLabel", docTree?.name ?: "已授权目录")
            put("folderUri", treeUri.toString())
            put("files", filesArray)
        }

        call.resolve(JSObject().apply {
            put("cancelled", false)
            put("result", folderResult)
        })
    }

    @PluginMethod
    fun scanAuthorizedFolder(call: PluginCall) {
        val folderUriStr = call.getString("folderUri")
        if (folderUriStr.isNullOrBlank()) {
            call.reject("Missing folderUri")
            return
        }
        val treeUri = Uri.parse(folderUriStr)
        val docTree = DocumentFile.fromTreeUri(context, treeUri)
        val filesArray = collectFitFilesFromTree(docTree)
        call.resolve(JSObject().put("files", filesArray))
    }

    private fun collectFitFilesFromTree(docTree: DocumentFile?): JSArray {
        val array = JSArray()
        if (docTree == null || !docTree.isDirectory) return array

        val fitDocs = docTree.listFiles()
            .filter { it.isFile && (it.name?.lowercase()?.endsWith(".fit") == true) }
            .sortedByDescending { it.lastModified() }
            .take(25)

        for (doc in fitDocs) {
            val payload = ShareIntentHandler.copyUriToPrivateVault(context, doc.uri, "folder_scan")
            if (payload != null) {
                array.put(payload)
            }
        }
        return array
    }

    @PluginMethod
    fun openStravaUpload(call: PluginCall) {
        val fileUri = call.getString("fileUri")
        val fileName = call.getString("fileName") ?: "ride.fit"
        if (fileUri.isNullOrBlank()) {
            call.reject("Missing fileUri")
            return
        }

        val intent = Intent(context, RideSyncWebView::class.java).apply {
            putExtra(RideSyncWebView.EXTRA_FILE_URI, fileUri)
            putExtra(RideSyncWebView.EXTRA_FILE_NAME, fileName)
        }
        startActivityForResult(call, intent, "handleStravaWebViewResult")
    }

    @ActivityCallback
    private fun handleStravaWebViewResult(call: PluginCall?, result: ActivityResult) {
        if (call == null) return
        val outcome = result.data?.getStringExtra(RideSyncWebView.EXTRA_OUTCOME)
            ?: "result_pending_confirmation"
        val message = result.data?.getStringExtra(RideSyncWebView.EXTRA_MESSAGE)

        val response = JSObject().apply {
            put("outcome", outcome)
            if (message != null) put("message", message)
        }
        call.resolve(response)
    }
}
