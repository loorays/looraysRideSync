package com.ridesync.app

import android.content.Intent
import android.os.Bundle
import com.getcapacitor.BridgeActivity

class MainActivity : BridgeActivity() {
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
}
