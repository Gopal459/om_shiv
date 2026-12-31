package com.propira.app

import android.app.Activity
import android.content.Intent
import android.net.Uri
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.BaseActivityEventListener
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.modules.core.DeviceEventManagerModule
import com.google.android.play.core.appupdate.AppUpdateInfo
import com.google.android.play.core.appupdate.AppUpdateManager
import com.google.android.play.core.appupdate.AppUpdateManagerFactory
import com.google.android.play.core.appupdate.AppUpdateOptions
import com.google.android.play.core.install.InstallStateUpdatedListener
import com.google.android.play.core.install.model.AppUpdateType
import com.google.android.play.core.install.model.InstallStatus
import com.google.android.play.core.install.model.UpdateAvailability

class InAppUpdateModule(
    private val reactContext: ReactApplicationContext
) : ReactContextBaseJavaModule(reactContext) {

    companion object {
        private const val REQUEST_CODE_UPDATE = 9412
        private const val EVENT_NAME = "InAppUpdateState"
    }

    private val appUpdateManager: AppUpdateManager = AppUpdateManagerFactory.create(reactContext)
    private var cachedUpdateInfo: AppUpdateInfo? = null
    private var pendingStartPromise: Promise? = null
    private var listenerRegistered = false

    private val installListener = InstallStateUpdatedListener { state ->
        val params = Arguments.createMap()
        val statusStr = when (state.installStatus()) {
            InstallStatus.PENDING -> "pending"
            InstallStatus.DOWNLOADING -> "downloading"
            InstallStatus.DOWNLOADED -> "downloaded"
            InstallStatus.INSTALLING -> "installing"
            InstallStatus.INSTALLED -> "installed"
            InstallStatus.FAILED -> "failed"
            InstallStatus.CANCELED -> "canceled"
            else -> "unknown"
        }
        params.putString("status", statusStr)
        val total = state.totalBytesToDownload()
        val downloaded = state.bytesDownloaded()
        val progress = if (total > 0L) ((downloaded * 100L) / total).toInt() else 0
        params.putInt("progress", progress)
        emitEvent(params)

        if (state.installStatus() == InstallStatus.INSTALLED ||
            state.installStatus() == InstallStatus.FAILED ||
            state.installStatus() == InstallStatus.CANCELED
        ) {
            unregisterListenerSafe()
        }
    }

    private val activityEventListener = object : BaseActivityEventListener() {
        override fun onActivityResult(
            activity: Activity,
            requestCode: Int,
            resultCode: Int,
            data: Intent?
        ) {
            if (requestCode == REQUEST_CODE_UPDATE) {
                val promise = pendingStartPromise
                pendingStartPromise = null
                if (resultCode == Activity.RESULT_OK) {
                    promise?.resolve("started")
                } else if (resultCode == Activity.RESULT_CANCELED) {
                    promise?.resolve("canceled")
                } else {
                    promise?.resolve("failed")
                }
            }
        }
    }

    init {
        reactContext.addActivityEventListener(activityEventListener)
    }

    override fun getName(): String = "InAppUpdateModule"

    private fun emitEvent(params: com.facebook.react.bridge.WritableMap) {
        if (reactContext.hasActiveReactInstance()) {
            reactContext
                .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
                .emit(EVENT_NAME, params)
        }
    }

    private fun unregisterListenerSafe() {
        if (listenerRegistered) {
            try {
                appUpdateManager.unregisterListener(installListener)
            } catch (_: Exception) {
            }
            listenerRegistered = false
        }
    }

    override fun invalidate() {
        unregisterListenerSafe()
        super.invalidate()
    }

    @ReactMethod
    fun getAppVersion(promise: Promise) {
        val result = Arguments.createMap().apply {
            putInt("versionCode", BuildConfig.VERSION_CODE)
            putString("versionName", BuildConfig.VERSION_NAME)
            putString("packageName", BuildConfig.APPLICATION_ID)
        }
        promise.resolve(result)
    }

    @ReactMethod
    fun checkForPlayUpdate(promise: Promise) {
        try {
            appUpdateManager.appUpdateInfo
                .addOnSuccessListener { info ->
                    cachedUpdateInfo = info
                    val map = Arguments.createMap().apply {
                        val availability = info.updateAvailability()
                        val installStatus = info.installStatus()
                        val status = when {
                            installStatus == InstallStatus.DOWNLOADED -> "downloaded"
                            availability == UpdateAvailability.DEVELOPER_TRIGGERED_UPDATE_IN_PROGRESS -> "in_progress"
                            availability == UpdateAvailability.UPDATE_AVAILABLE -> "update_available"
                            else -> "up_to_date"
                        }
                        putString("status", status)
                        putInt("availableVersionCode", info.availableVersionCode())
                        putInt("updatePriority", info.updatePriority())
                        putInt("stalenessDays", info.clientVersionStalenessDays() ?: 0)
                        putBoolean("isImmediateAllowed", info.isUpdateTypeAllowed(AppUpdateType.IMMEDIATE))
                        putBoolean("isFlexibleAllowed", info.isUpdateTypeAllowed(AppUpdateType.FLEXIBLE))
                    }
                    promise.resolve(map)
                }
                .addOnFailureListener {
                    // Gracefully resolve unavailable on sideloaded / non-Play installs
                    val map = Arguments.createMap().apply {
                        putString("status", "unavailable")
                        putInt("availableVersionCode", BuildConfig.VERSION_CODE)
                        putInt("updatePriority", 0)
                        putInt("stalenessDays", 0)
                        putBoolean("isImmediateAllowed", false)
                        putBoolean("isFlexibleAllowed", false)
                    }
                    promise.resolve(map)
                }
        } catch (_: Exception) {
            val map = Arguments.createMap().apply {
                putString("status", "unavailable")
            }
            promise.resolve(map)
        }
    }

    @ReactMethod
    fun startPlayUpdate(immediate: Boolean, promise: Promise) {
        val activity = reactContext.currentActivity
        if (activity == null) {
            promise.resolve("no_activity")
            return
        }

        val launchFlow: (AppUpdateInfo) -> Unit = { info ->
            val updateType = if (immediate && info.isUpdateTypeAllowed(AppUpdateType.IMMEDIATE)) {
                AppUpdateType.IMMEDIATE
            } else {
                AppUpdateType.FLEXIBLE
            }

            if (!info.isUpdateTypeAllowed(updateType)) {
                promise.resolve("not_allowed")
            } else {
                if (updateType == AppUpdateType.FLEXIBLE && !listenerRegistered) {
                    appUpdateManager.registerListener(installListener)
                    listenerRegistered = true
                }
                pendingStartPromise = promise
                try {
                    val started = appUpdateManager.startUpdateFlowForResult(
                        info,
                        activity,
                        AppUpdateOptions.defaultOptions(updateType),
                        REQUEST_CODE_UPDATE
                    )
                    if (!started) {
                        pendingStartPromise = null
                        promise.resolve("not_started")
                    }
                } catch (_: Exception) {
                    pendingStartPromise = null
                    promise.resolve("error")
                }
            }
        }

        val info = cachedUpdateInfo
        if (info != null) {
            launchFlow(info)
        } else {
            appUpdateManager.appUpdateInfo
                .addOnSuccessListener { fresh ->
                    cachedUpdateInfo = fresh
                    launchFlow(fresh)
                }
                .addOnFailureListener {
                    promise.resolve("unavailable")
                }
        }
    }

    @ReactMethod
    fun completePlayUpdate(promise: Promise) {
        try {
            appUpdateManager.completeUpdate()
                .addOnSuccessListener { promise.resolve(true) }
                .addOnFailureListener { promise.resolve(false) }
        } catch (_: Exception) {
            promise.resolve(false)
        }
    }

    @ReactMethod
    fun openPlayStore(promise: Promise) {
        val pkg = BuildConfig.APPLICATION_ID
        val activity = reactContext.currentActivity
        val targetContext = activity ?: reactContext
        try {
            val marketIntent = Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=$pkg")).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            targetContext.startActivity(marketIntent)
            promise.resolve(true)
        } catch (_: Exception) {
            try {
                val webIntent = Intent(
                    Intent.ACTION_VIEW,
                    Uri.parse("https://play.google.com/store/apps/details?id=$pkg")
                ).apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                targetContext.startActivity(webIntent)
                promise.resolve(true)
            } catch (_: Exception) {
                promise.resolve(false)
            }
        }
    }

    @ReactMethod
    fun addListener(eventName: String) {
        // Required for NativeEventEmitter compatibility
    }

    @ReactMethod
    fun removeListeners(count: Int) {
        // Required for NativeEventEmitter compatibility
    }
}

