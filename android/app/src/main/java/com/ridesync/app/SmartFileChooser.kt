package com.ridesync.app

import android.net.Uri
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebView

class SmartFileChooser(
    private val pendingFileUri: Uri,
    private val fileName: String,
    private val onAutoInjected: (String) -> Unit,
    private val onProgressChangedCallback: (Int) -> Unit
) : WebChromeClient() {

    override fun onProgressChanged(view: WebView?, newProgress: Int) {
        super.onProgressChanged(view, newProgress)
        onProgressChangedCallback(newProgress)
    }

    override fun onShowFileChooser(
        webView: WebView?,
        filePathCallback: ValueCallback<Array<Uri>>?,
        fileChooserParams: FileChooserParams?
    ): Boolean {
        if (filePathCallback == null) return false
        filePathCallback.onReceiveValue(arrayOf(pendingFileUri))
        onAutoInjected(fileName)
        return true
    }
}
