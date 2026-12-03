package net.bodz.uxp.core

import android.util.Log
import java.io.File

/**
 * JNI / System.loadLibrary wrapper around libxray (port/xray-core C ABI).
 * When the .so is absent (dev without NDK), methods no-op with logged warnings.
 */
object XrayBridge {
    private const val TAG = "XrayBridge"
    private var loaded = false
    private var stubRunning = false

    fun load() {
        if (loaded) return
        try {
            System.loadLibrary("xray")
            loaded = true
            Log.i(TAG, "libxray loaded: ${nativeVersion()}")
        } catch (e: UnsatisfiedLinkError) {
            Log.w(TAG, "libxray not packaged — stub mode (${e.message})")
            loaded = false
        }
    }

    fun version(): String =
        if (loaded) runCatching { nativeVersion() }.getOrElse { "stub" } else "stub"

    fun start(configJson: File): Boolean {
        if (!configJson.isFile) {
            Log.e(TAG, "missing config ${configJson.absolutePath}")
            return false
        }
        if (!loaded) {
            stubRunning = true
            Log.w(TAG, "stub start ${configJson.name}")
            return true
        }
        val rc = nativeStart(configJson.absolutePath)
        if (rc != 0) {
            Log.e(TAG, "xray_start rc=$rc err=${nativeLastError()}")
            return false
        }
        return true
    }

    fun stop() {
        if (!loaded) {
            stubRunning = false
            return
        }
        nativeStop()
    }

    fun running(): Boolean =
        if (loaded) nativeRunning() else stubRunning

    private external fun nativeVersion(): String
    private external fun nativeLastError(): String
    private external fun nativeStart(path: String): Int
    private external fun nativeStop()
    private external fun nativeRunning(): Boolean
}
