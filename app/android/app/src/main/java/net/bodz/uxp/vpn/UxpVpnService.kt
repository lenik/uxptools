package net.bodz.uxp.vpn

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Intent
import android.net.VpnService
import android.os.Build
import android.os.ParcelFileDescriptor
import android.util.Log
import net.bodz.uxp.UxpApp
import net.bodz.uxp.core.XrayBridge
import java.io.File

/**
 * System VPN front for libxray. v1 establishes a TUN and starts Xray with
 * the active runtime/xray.json; packet copy loop is filled in when NDK lib
 * is linked (hev-socks5 / xray tun inbound).
 */
class UxpVpnService : VpnService() {
    private var tun: ParcelFileDescriptor? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_STOP -> {
                stopVpn()
                stopSelf()
                return START_NOT_STICKY
            }
            else -> startVpn()
        }
        return START_STICKY
    }

    private fun startVpn() {
        ensureNotification()
        if (tun != null) return
        val builder = Builder()
            .setSession("uxp")
            .addAddress("10.8.0.2", 32)
            .addDnsServer("1.1.1.1")
            .addRoute("0.0.0.0", 0)
            .setMtu(1500)
        tun = builder.establish()
        val cfg = File(UxpApp.instance.dataRoot, "runtime/xray.json")
        if (!cfg.isFile) {
            cfg.parentFile?.mkdirs()
            cfg.writeText(MINIMAL_XRAY_JSON.trimIndent())
        }
        XrayBridge.start(cfg)
        Log.i(TAG, "VPN up; xray running=${XrayBridge.running()}")
    }

    private fun stopVpn() {
        XrayBridge.stop()
        tun?.close()
        tun = null
        Log.i(TAG, "VPN down")
    }

    override fun onDestroy() {
        stopVpn()
        super.onDestroy()
    }

    private fun ensureNotification() {
        val channelId = "uxp-vpn"
        if (Build.VERSION.SDK_INT >= 26) {
            val nm = getSystemService(NotificationManager::class.java)
            nm.createNotificationChannel(
                NotificationChannel(channelId, "uxp VPN", NotificationManager.IMPORTANCE_LOW),
            )
        }
        val n = Notification.Builder(this, channelId)
            .setContentTitle("uxp")
            .setContentText("VPN active")
            .setSmallIcon(android.R.drawable.ic_lock_lock)
            .build()
        startForeground(1, n)
    }

    companion object {
        const val ACTION_STOP = "net.bodz.uxp.vpn.STOP"
        private const val TAG = "UxpVpnService"
        private val MINIMAL_XRAY_JSON = """
            {
              "log": { "loglevel": "warning" },
              "inbounds": [{
                "tag": "socks",
                "port": 10808,
                "listen": "127.0.0.1",
                "protocol": "socks",
                "settings": { "udp": true }
              }],
              "outbounds": [{ "protocol": "freedom", "tag": "direct" }]
            }
        """
    }
}
