package com.ridesync.app

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebView

/**
 * SmartFileChooser intercepts Strava's `<input type="file">` (Choose Files)
 * inside Android WebView via `onShowFileChooser()` and returns the pre-selected
 * RideSync FIT Content URI without opening an external system file picker.
 */
class SmartFileChooser(
    private val context: Context,
    private val getPreparedFitUri: () -> Uri?,
    private val onChooserTriggered: (fileProvided: Boolean) -> Unit
) : WebChromeClient() {

    private var activeCallback: ValueCallback<Array<Uri>>? = null

    override fun onShowFileChooser(
        webView: WebView?,
        filePathCallback: ValueCallback<Array<Uri>>?,
        fileChooserParams: FileChooserParams?
    ): Boolean {
        // Cancel any lingering callback before handling the new request
        activeCallback?.onReceiveValue(null)
        activeCallback = filePathCallback

        val preparedUri = getPreparedFitUri()
        if (preparedUri != null) {
            try {
                // Ensure the WebView package/process has read permission for this Content URI
                context.grantUriPermission(
                    context.packageName,
                    preparedUri,
                    Intent.FLAG_GRANT_READ_URI_PERMISSION
                )
            } catch (_: SecurityException) {
                // FileProvider URIs owned by our own app already allow internal reading
            }

            activeCallback?.onReceiveValue(arrayOf(preparedUri))
            activeCallback = null
            onChooserTriggered(true)
            return true
        }

        // No FIT file armed: cancel cleanly so WebView does not hang
        activeCallback?.onReceiveValue(null)
        activeCallback = null
        onChooserTriggered(false)
        return true
    }

    fun cancelPendingCallback() {
        activeCallback?.onReceiveValue(null)
        activeCallback = null
    }
}
