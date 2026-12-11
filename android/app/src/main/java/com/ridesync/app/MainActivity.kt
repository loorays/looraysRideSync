package com.ridesync.app

import android.content.Intent
import android.graphics.Rect
import android.os.Build
import android.os.Bundle
import android.view.MotionEvent
import android.view.ViewTreeObserver
import android.view.WindowManager
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import com.getcapacitor.BridgeActivity

class MainActivity : BridgeActivity() {
    private var isStatusBarHiddenLocked = false
    private var savedDisplayCutoutMode: Int? = null
    private var statusBarGuardListener: ViewTreeObserver.OnGlobalLayoutListener? = null
    private var lastExclusionWidth = 0
    private var lastExclusionHeight = 0

    private val rehideRunnable = Runnable {
        if (isStatusBarHiddenLocked) {
            applyStatusBarImmersiveState(true)
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        registerPlugin(RideSyncPlugin::class.java)
        super.onCreate(savedInstanceState)
        ShareIntentHandler.handleIntent(this, intent)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        ShareIntentHandler.handleIntent(this, intent)
        bridge?.triggerWindowJSEvent("ridesyncShareIntent")
    }

    fun setStatusBarHiddenLocked(hidden: Boolean) {
        isStatusBarHiddenLocked = hidden
        if (hidden) {
            installStatusBarGuard()
        } else {
            removeStatusBarGuard()
        }
        applyStatusBarImmersiveState(hidden)
    }

    private fun isStatusBarCurrentlyVisible(): Boolean {
        val decor = window?.decorView ?: return false
        val insets = ViewCompat.getRootWindowInsets(decor) ?: return false
        return insets.isVisible(WindowInsetsCompat.Type.statusBars())
    }

    private fun updateGestureExclusionIfNeeded(decorWidth: Int, decorHeight: Int) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return
        if (decorWidth <= 0 || decorHeight <= 0) return
        if (decorWidth == lastExclusionWidth && decorHeight == lastExclusionHeight) return
        lastExclusionWidth = decorWidth
        lastExclusionHeight = decorHeight
        window?.decorView?.systemGestureExclusionRects = listOf(Rect(0, 0, decorWidth, decorHeight))
    }

    private fun applyStatusBarImmersiveState(hidden: Boolean) {
        val win = window ?: return
        val decor = win.decorView
        val controller = WindowCompat.getInsetsController(win, decor)

        if (hidden) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                val lp = win.attributes
                if (savedDisplayCutoutMode == null) {
                    savedDisplayCutoutMode = lp.layoutInDisplayCutoutMode
                }
                if (lp.layoutInDisplayCutoutMode != WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES) {
                    lp.layoutInDisplayCutoutMode =
                        WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
                    win.attributes = lp
                }
            }

            @Suppress("DEPRECATION")
            win.addFlags(WindowManager.LayoutParams.FLAG_FULLSCREEN)

            controller.systemBarsBehavior =
                WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            controller.hide(WindowInsetsCompat.Type.statusBars())

            updateGestureExclusionIfNeeded(decor.width, decor.height)
        } else {
            decor.removeCallbacks(rehideRunnable)
            lastExclusionWidth = 0
            lastExclusionHeight = 0

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                decor.systemGestureExclusionRects = emptyList()
            }

            @Suppress("DEPRECATION")
            win.clearFlags(WindowManager.LayoutParams.FLAG_FULLSCREEN)

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P && savedDisplayCutoutMode != null) {
                val lp = win.attributes
                val prevMode = savedDisplayCutoutMode!!
                if (lp.layoutInDisplayCutoutMode != prevMode) {
                    lp.layoutInDisplayCutoutMode = prevMode
                    win.attributes = lp
                }
                savedDisplayCutoutMode = null
            }

            controller.show(WindowInsetsCompat.Type.statusBars())
        }
    }

    private fun installStatusBarGuard() {
        val decor = window?.decorView ?: return
        if (statusBarGuardListener != null) return
        val listener = ViewTreeObserver.OnGlobalLayoutListener {
            if (!isStatusBarHiddenLocked) return@OnGlobalLayoutListener
            updateGestureExclusionIfNeeded(decor.width, decor.height)
            if (isStatusBarCurrentlyVisible()) {
                decor.removeCallbacks(rehideRunnable)
                decor.post(rehideRunnable)
            }
        }
        statusBarGuardListener = listener
        decor.viewTreeObserver.addOnGlobalLayoutListener(listener)
    }

    private fun removeStatusBarGuard() {
        val decor = window?.decorView ?: return
        decor.removeCallbacks(rehideRunnable)
        val listener = statusBarGuardListener ?: return
        if (decor.viewTreeObserver.isAlive) {
            decor.viewTreeObserver.removeOnGlobalLayoutListener(listener)
        }
        statusBarGuardListener = null
    }

    override fun dispatchTouchEvent(ev: MotionEvent): Boolean {
        if (isStatusBarHiddenLocked && isStatusBarCurrentlyVisible()) {
            val decor = window?.decorView
            decor?.removeCallbacks(rehideRunnable)
            decor?.post(rehideRunnable)
        }
        return super.dispatchTouchEvent(ev)
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus && isStatusBarHiddenLocked) {
            applyStatusBarImmersiveState(true)
        }
    }

    override fun onResume() {
        super.onResume()
        if (isStatusBarHiddenLocked) {
            applyStatusBarImmersiveState(true)
        }
    }

    override fun onDestroy() {
        removeStatusBarGuard()
        super.onDestroy()
    }
}

