package com.ridesync.app

import android.annotation.SuppressLint
import android.app.Activity
import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.os.Bundle
import android.view.Gravity
import android.view.ViewGroup
import android.webkit.CookieManager
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Toast
import androidx.appcompat.app.AppCompatActivity

/**
 * Native Android WebView activity for Strava Smart Web Upload.
 * Preserves normal Strava WebView login cookies without reading or exporting them.
 * Never auto-submits forms or bypasses Strava security checks.
 */
class RideSyncWebView : AppCompatActivity() {

    companion object {
        const val EXTRA_FILE_URI = "extra_file_uri"
        const val EXTRA_FILE_NAME = "extra_file_name"
        const val EXTRA_OUTCOME = "extra_outcome"
        const val EXTRA_MESSAGE = "extra_message"

        const val STRAVA_UPLOAD_URL = "https://www.strava.com/upload/select"
    }

    private lateinit var webView: WebView
    private lateinit var smartChooser: SmartFileChooser
    private lateinit var statusLabel: TextView
    private var preparedUri: Uri? = null
    private var preparedFileName: String = ""

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val uriStr = intent.getStringExtra(EXTRA_FILE_URI)
        preparedUri = uriStr?.let { Uri.parse(it) }
        preparedFileName = intent.getStringExtra(EXTRA_FILE_NAME) ?: "ride.fit"

        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
            setBackgroundColor(Color.parseColor("#0B0D10"))
        }

        // Top native action bar
        val topBar = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(24, 20, 24, 20)
            setBackgroundColor(Color.parseColor("#14181F"))
        }

        val cancelBtn = Button(this).apply {
            text = "返回"
            setTextColor(Color.WHITE)
            setBackgroundColor(Color.TRANSPARENT)
            setOnClickListener {
                finishWithOutcome("result_pending_confirmation", null)
            }
        }

        statusLabel = TextView(this).apply {
            text = "已就绪：$preparedFileName"
            setTextColor(Color.parseColor("#E2E8F0"))
            textSize = 13f
            layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f).apply {
                marginStart = 16
                marginEnd = 16
            }
            maxLines = 1
        }

        val confirmBtn = Button(this).apply {
            text = "我已上传"
            setTextColor(Color.WHITE)
            setBackgroundColor(Color.parseColor("#FC4C02"))
            setPadding(28, 12, 28, 12)
            setOnClickListener {
                finishWithOutcome("user_confirmed_upload", null)
            }
        }

        topBar.addView(cancelBtn)
        topBar.addView(statusLabel)
        topBar.addView(confirmBtn)

        webView = WebView(this).apply {
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                0,
                1f
            )
        }

        root.addView(topBar)
        root.addView(webView)
        setContentView(root)

        configureWebView()
        webView.loadUrl(STRAVA_UPLOAD_URL)
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun configureWebView() {
        val settings: WebSettings = webView.settings
        settings.javaScriptEnabled = true
        settings.domStorageEnabled = true
        settings.allowFileAccess = false
        settings.allowContentAccess = true
        settings.loadsImagesAutomatically = true
        settings.useWideViewPort = true
        settings.loadWithOverviewMode = true

        // Preserve Strava session login state inside WebView naturally
        val cookieManager = CookieManager.getInstance()
        cookieManager.setAcceptCookie(true)
        cookieManager.setAcceptThirdPartyCookies(webView, true)

        smartChooser = SmartFileChooser(
            context = this,
            getPreparedFitUri = { preparedUri },
            onChooserTriggered = { provided ->
                runOnUiThread {
                    if (provided) {
                        statusLabel.text = "已自动填入：$preparedFileName（请在网页点击上传）"
                        Toast.makeText(
                            this,
                            "已自动选择 $preparedFileName，请在 Strava 网页点击 Upload 完成上传",
                            Toast.LENGTH_SHORT
                        ).show()
                    } else {
                        statusLabel.text = "未检测到待上传的 FIT URI"
                    }
                }
            }
        )

        webView.webChromeClient = smartChooser
        webView.webViewClient = object : WebViewClient() {
            override fun onReceivedError(
                view: WebView?,
                request: WebResourceRequest?,
                error: WebResourceError?
            ) {
                if (request?.isForMainFrame == true) {
                    statusLabel.text = "Strava 网页加载失败，请检查网络或兼容性"
                }
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                super.onPageFinished(view, url)
                if (url != null && url.contains("/upload/select")) {
                    statusLabel.text = "点击网页 Choose Files 自动选择：$preparedFileName"
                } else if (url != null && url.contains("/login")) {
                    statusLabel.text = "请先登录您的 Strava 账号"
                }
            }
        }
    }

    private fun finishWithOutcome(outcome: String, message: String?) {
        val data = Intent().apply {
            putExtra(EXTRA_OUTCOME, outcome)
            if (message != null) putExtra(EXTRA_MESSAGE, message)
        }
        setResult(Activity.RESULT_OK, data)
        finish()
    }

    override fun onBackPressed() {
        if (this::webView.isInitialized && webView.canGoBack()) {
            webView.goBack()
        } else {
            finishWithOutcome("result_pending_confirmation", null)
        }
    }

    override fun onDestroy() {
        if (this::smartChooser.isInitialized) {
            smartChooser.cancelPendingCallback()
        }
        if (this::webView.isInitialized) {
            webView.destroy()
        }
        super.onDestroy()
    }
}
