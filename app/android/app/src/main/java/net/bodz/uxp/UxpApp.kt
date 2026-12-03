package net.bodz.uxp

import android.app.Application
import net.bodz.uxp.api.LocalApiServer
import net.bodz.uxp.core.XrayBridge
import java.io.File

class UxpApp : Application() {
    lateinit var dataRoot: File
        private set
    lateinit var api: LocalApiServer
        private set

    override fun onCreate() {
        super.onCreate()
        instance = this
        dataRoot = File(filesDir, "uxptools").also { it.mkdirs() }
        File(dataRoot, "uxplocal.1").mkdirs()
        XrayBridge.load()
        api = LocalApiServer(this, listenPort = 2499)
        api.start()
    }

    override fun onTerminate() {
        api.stop()
        XrayBridge.stop()
        super.onTerminate()
    }

    companion object {
        lateinit var instance: UxpApp
            private set
    }
}
