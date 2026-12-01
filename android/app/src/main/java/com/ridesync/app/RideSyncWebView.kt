package com.ridesync.app

import android.annotation.SuppressLint
import android.app.Activity
import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.os.Bundle
import android.text.TextUtils
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.webkit.CookieManager
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.TextView
import androidx.activity.OnBackPressedCallback
import androidx.appcompat.app.AppCompatActivity
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import java.io.File

class RideSyncWebView : AppCompatActivity() {

    companion object {
        const val EXTRA_FILE_URI = "extra_file_uri"
        const val EXTRA_FILE_NAME = "extra_file_name"
        const val EXTRA_MIME_TYPE = "extra_mime_type"
        const val EXTRA_OUTCOME = "extra_outcome"
        const val EXTRA_MESSAGE = "extra_message"
        private const val STRAVA_UPLOAD_URL = "https://www.strava.com/upload/select"
    }

    private var webView: WebView? = null
    private var fileInjected = false
    private lateinit var statusSubtitle: TextView
    private lateinit var progressBar: ProgressBar
    private lateinit var confirmBtn: Button

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val fileUriStr = intent.getStringExtra(EXTRA_FILE_URI)
        val fileName = intent.getStringExtra(EXTRA_FILE_NAME) ?: "ride.fit"

        if (fileUriStr.isNullOrBlank()) {
            finishWithOutcome("incompatible", "Missing FIT file URI")
            return
        }

        val parsedUri = Uri.parse(fileUriStr)
        if (!canOpenUri(parsedUri)) {
            finishWithOutcome("incompatible", "FIT file is not available in local vault")
            return
        }

        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
            setBackgroundColor(Color.WHITE)
        }

        // Top Bar
        val topBar = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setBackgroundColor(Color.parseColor("#FAF8F7"))
            setPadding(dp(12), dp(10), dp(12), dp(10))
        }

        val closeBtn = Button(this).apply {
            text = "关闭"
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f)
            setTextColor(Color.parseColor("#374151"))
            setBackgroundColor(Color.TRANSPARENT)
            setPadding(dp(8), dp(6), dp(8), dp(6))
            setOnClickListener { handleExit() }
        }

        val titleCol = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
            setPadding(dp(8), 0, dp(8), 0)
        }

        val titleView = TextView(this).apply {
            text = "Strava 上传"
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 15f)
            setTextColor(Color.parseColor("#111827"))
            paint.isFakeBoldText = true
            maxLines = 1
            ellipsize = TextUtils.TruncateAt.END
        }

        statusSubtitle = TextView(this).apply {
            text = "已就绪: $fileName (点击 Choose Files 自动填入)"
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 11f)
            setTextColor(Color.parseColor("#6B7280"))
            maxLines = 1
            ellipsize = TextUtils.TruncateAt.END
        }

        titleCol.addView(titleView)
        titleCol.addView(statusSubtitle)

        confirmBtn = Button(this).apply {
            text = "我已上传"
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
            setTextColor(Color.WHITE)
            setBackgroundColor(Color.parseColor("#FC4C02"))
            setPadding(dp(12), dp(6), dp(12), dp(6))
            setOnClickListener {
                finishWithOutcome("user_confirmed_upload")
            }
        }

        topBar.addView(closeBtn)
        topBar.addView(titleCol)
        topBar.addView(confirmBtn)

        progressBar = ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal).apply {
            max = 100
            progress = 0
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                dp(3)
            )
        }

        val wv = WebView(this).apply {
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                0,
                1f
            )
        }
        webView = wv

        CookieManager.getInstance().apply {
            setAcceptCookie(true)
            setAcceptThirdPartyCookies(wv, true)
        }

        wv.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            allowFileAccess = false
            allowContentAccess = true
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            useWideViewPort = true
            loadWithOverviewMode = true
        }

        wv.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
                val scheme = request?.url?.scheme?.lowercase()
                if (scheme != null && scheme != "http" && scheme != "https") {
                    return true
                }
                return false
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                super.onPageFinished(view, url)
                if (!url.isNullOrBlank() && (url.contains("/activities/") || url.contains("/upload/confirm"))) {
                    statusSubtitle.text = "检测到 Strava 已提交，可点击右侧「我已上传」"
                    statusSubtitle.setTextColor(Color.parseColor("#059669"))
                }
            }
        }

        wv.webChromeClient = SmartFileChooser(
            pendingFileUri = parsedUri,
            fileName = fileName,
            onAutoInjected = { injectedName ->
                runOnUiThread {
                    fileInjected = true
                    statusSubtitle.text = "已自动填入: $injectedName"
                    statusSubtitle.setTextColor(Color.parseColor("#FC4C02"))
                }
            },
            onProgressChangedCallback = { progress ->
                runOnUiThread {
                    progressBar.progress = progress
                    progressBar.visibility = if (progress in 1..99) View.VISIBLE else View.INVISIBLE
                }
            }
        )

        root.addView(topBar)
        root.addView(progressBar)
        root.addView(wv)
        setContentView(root)

        ViewCompat.setOnApplyWindowInsetsListener(root) { _, insets ->
            val bars = insets.getInsets(
                WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout()
            )
            topBar.setPadding(
                dp(12) + bars.left,
                dp(10) + bars.top,
                dp(12) + bars.right,
                dp(10)
            )
            root.setPadding(0, 0, 0, bars.bottom)
            insets
        }

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (wv.canGoBack()) {
                    wv.goBack()
                } else {
                    handleExit()
                }
            }
        })

        wv.loadUrl(STRAVA_UPLOAD_URL)
    }

    private fun canOpenUri(uri: Uri): Boolean {
        return try {
            contentResolver.openInputStream(uri)?.use { true } ?: false
        } catch (_: Exception) {
            val path = uri.path
            !path.isNullOrBlank() && File(path).exists()
        }
    }

    private fun handleExit() {
        val outcome = if (fileInjected) "result_pending_confirmation" else "cancelled"
        finishWithOutcome(outcome)
    }

    private fun finishWithOutcome(outcome: String, message: String? = null) {
        val data = Intent().apply {
            putExtra(EXTRA_OUTCOME, outcome)
            if (!message.isNullOrBlank()) {
                putExtra(EXTRA_MESSAGE, message)
            }
        }
        setResult(Activity.RESULT_OK, data)
        finish()
    }

    private fun dp(value: Int): Int {
        return TypedValue.applyDimension(
            TypedValue.COMPLEX_UNIT_DIP,
            value.toFloat(),
            resources.displayMetrics
        ).toInt()
    }

    override fun onDestroy() {
        webView?.apply {
            stopLoading()
            webChromeClient = null
            destroy()
        }
        webView = null
        super.onDestroy()
    }
}
