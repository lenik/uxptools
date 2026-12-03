package net.bodz.uxp.api

import android.content.Context
import android.content.Intent
import android.net.VpnService
import android.util.Log
import net.bodz.uxp.UxpApp
import net.bodz.uxp.core.XrayBridge
import net.bodz.uxp.vpn.UxpVpnService
import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedReader
import java.io.File
import java.io.InputStreamReader
import java.io.OutputStream
import java.net.ServerSocket
import java.net.Socket
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.concurrent.thread

/**
 * Minimal HTTP/1.1 server implementing docs/api-native-v1.md on 127.0.0.1.
 */
class LocalApiServer(
    private val ctx: Context,
    private val listenPort: Int = 2499,
) {
    private val running = AtomicBoolean(false)
    private var server: ServerSocket? = null
    private val pool = Executors.newCachedThreadPool()

    fun start() {
        if (!running.compareAndSet(false, true)) return
        thread(name = "uxp-api", isDaemon = true) {
            try {
                val ss = ServerSocket(listenPort, 50, java.net.InetAddress.getByName("127.0.0.1"))
                server = ss
                Log.i(TAG, "API listening on 127.0.0.1:$listenPort")
                while (running.get()) {
                    val sock = ss.accept()
                    pool.execute { handle(sock) }
                }
            } catch (e: Exception) {
                if (running.get()) Log.e(TAG, "API server: $e")
            }
        }
    }

    fun stop() {
        running.set(false)
        runCatching { server?.close() }
        pool.shutdownNow()
    }

    private fun handle(sock: Socket) {
        sock.use { s ->
            val br = BufferedReader(InputStreamReader(s.getInputStream()))
            val line = br.readLine() ?: return
            val parts = line.split(" ")
            if (parts.size < 2) return
            val method = parts[0]
            val pathQ = parts[1]
            val path = pathQ.substringBefore('?')
            val query = pathQ.substringAfter('?', "")
            var contentLength = 0
            while (true) {
                val h = br.readLine() ?: break
                if (h.isEmpty()) break
                if (h.startsWith("Content-Length:", ignoreCase = true)) {
                    contentLength = h.substringAfter(':').trim().toIntOrNull() ?: 0
                }
            }
            val body = if (contentLength > 0) {
                val buf = CharArray(contentLength)
                var off = 0
                while (off < contentLength) {
                    val n = br.read(buf, off, contentLength - off)
                    if (n < 0) break
                    off += n
                }
                String(buf, 0, off)
            } else ""
            val (code, ctype, payload) = dispatch(method, path, query, body)
            writeResponse(s.getOutputStream(), code, ctype, payload)
        }
    }

    private fun dispatch(
        method: String,
        path: String,
        query: String,
        body: String,
    ): Triple<Int, String, ByteArray> {
        return try {
            when {
                method == "GET" && path == "/api/health" ->
                    json(200, JSONObject().put("ok", true).put("native", true).put("platform", "android"))
                method == "GET" && path == "/api/about" ->
                    json(
                        200,
                        JSONObject()
                            .put("name", "uxp-android")
                            .put("version", "1.1.4")
                            .put("xray", XrayBridge.version())
                            .put("license", "AGPL-3+ (uxptools); Xray-core MPL-2.0"),
                    )
                method == "GET" && path == "/api/instances" ->
                    json(200, JSONObject().put("local", localSummaries()).put("remotes", JSONArray()))
                method == "GET" && path == "/api/mon" ->
                    json(200, JSONArray().put(monStatus("1")))
                method == "GET" && path.startsWith("/api/mon/") -> {
                    val code = path.removePrefix("/api/mon/").substringBefore('/')
                    if (query.contains("stream=1")) {
                        // Simplified: one-shot JSON as final "done" (SSE later)
                        json(200, monStatus(code))
                    } else {
                        json(200, monStatus(code))
                    }
                }
                method == "GET" && path == "/api/sysproxy" ->
                    json(
                        200,
                        JSONObject()
                            .put("enabled", XrayBridge.running())
                            .put("supported", true)
                            .put("platform", "android")
                            .put("server", if (XrayBridge.running()) "vpn" else JSONObject.NULL),
                    )
                method == "POST" && path == "/api/sysproxy" -> {
                    val en = JSONObject(body.ifBlank { "{}" }).optBoolean("enable", false)
                    if (en) startVpn() else stopVpn()
                    json(200, JSONObject().put("ok", true).put("enabled", en))
                }
                method == "GET" && path == "/api/settings" -> json(200, loadSettings())
                method == "PUT" && path == "/api/settings" -> {
                    saveSettings(JSONObject(body.ifBlank { "{}" }))
                    json(200, JSONObject().put("ok", true).put("settings", loadSettings()))
                }
                method == "POST" && path == "/api/settings/default-node" -> {
                    val s = loadSettings()
                    s.put("default_node", JSONObject(body.ifBlank { "{}" }))
                    saveSettings(s)
                    json(200, JSONObject().put("ok", true).put("settings", s))
                }
                method == "POST" && path.matches(Regex("/api/life/[^/]+/(up|down|restart|status|prepare)")) -> {
                    val segs = path.split('/')
                    val action = segs.last()
                    when (action) {
                        "up", "restart" -> {
                            startVpn()
                            json(200, JSONObject().put("ok", true).put("code", 0))
                        }
                        "down" -> {
                            stopVpn()
                            json(200, JSONObject().put("ok", true).put("code", 0))
                        }
                        else -> json(200, JSONObject().put("ok", true).put("code", 0))
                    }
                }
                method == "POST" && path.matches(Regex("/api/life/[^/]+/channel/(up|down)")) ->
                    json(200, JSONObject().put("ok", true).put("code", 0))
                method == "POST" && path.startsWith("/api/probe/") ->
                    json(
                        200,
                        JSONObject()
                            .put("name", "uxplocal.1")
                            .put("ok", true)
                            .put("results", JSONArray())
                            .put("summary", JSONObject().put("total", 0).put("ok", 0).put("fail", 0).put("okRate", 0)),
                    )
                method == "GET" && (path == "/" || path.startsWith("/assets/") || path.endsWith(".js") ||
                    path.endsWith(".css") || path.endsWith(".html") || path.endsWith(".svg") ||
                    path.endsWith(".png") || path.endsWith(".ico") || path.endsWith(".woff2")) ->
                    serveStatic(path)
                path.startsWith("/api/") ->
                    json(501, JSONObject().put("ok", false).put("error", "not available on native v1"))
                else ->
                    serveStatic(if (path == "/" ) "/index.html" else path)
            }
        } catch (e: Exception) {
            json(500, JSONObject().put("ok", false).put("error", e.message ?: "error"))
        }
    }

    private fun serveStatic(path: String): Triple<Int, String, ByteArray> {
        val rel = when {
            path == "/" || path.isEmpty() -> "index.html"
            path.startsWith("/") -> path.removePrefix("/")
            else -> path
        }
        return try {
            ctx.assets.open(rel).use { inp ->
                val bytes = inp.readBytes()
                val ctype = when {
                    rel.endsWith(".html") -> "text/html; charset=utf-8"
                    rel.endsWith(".js") -> "application/javascript"
                    rel.endsWith(".css") -> "text/css"
                    rel.endsWith(".svg") -> "image/svg+xml"
                    rel.endsWith(".png") -> "image/png"
                    else -> "application/octet-stream"
                }
                Triple(200, ctype, bytes)
            }
        } catch (_: Exception) {
            // SPA fallback
            try {
                ctx.assets.open("index.html").use {
                    Triple(200, "text/html; charset=utf-8", it.readBytes())
                }
            } catch (_: Exception) {
                Triple(
                    200,
                    "text/html; charset=utf-8",
                    """
                    <!doctype html><meta charset=utf-8>
                    <title>uxp</title>
                    <p>uxp native API on :$listenPort — run <code>pnpm build</code> and
                    copy <code>web/dist</code> into assets (or rebuild app).</p>
                    <script>window.uxpDesktop={platform:'android',packaged:true,apiBase:'http://127.0.0.1:$listenPort'}</script>
                    """.trimIndent().toByteArray(),
                )
            }
        }
    }

    private fun localSummaries(): JSONArray {
        val arr = JSONArray()
        arr.put(
            JSONObject()
                .put("name", "uxplocal.1")
                .put("port_base", "5018")
                .put("target", "native"),
        )
        return arr
    }

    private fun monStatus(code: String): JSONObject {
        val name = if (code.startsWith("uxplocal.")) code else "uxplocal.$code"
        val up = XrayBridge.running()
        return JSONObject()
            .put("name", name)
            .put("path", File(UxpApp.instance.dataRoot, name).absolutePath)
            .put("mode", "android")
            .put("channels", JSONArray())
            .put(
                "health",
                JSONObject()
                    .put("ok", up)
                    .put("complete", up)
                    .put("headline", if (up) "VPN/Xray up" else "VPN/Xray down"),
            )
            .put("router", JSONObject().put("listening", up).put("port", 10808))
    }

    private fun settingsFile(): File = File(UxpApp.instance.dataRoot, "client.json")

    private fun loadSettings(): JSONObject {
        val f = settingsFile()
        if (!f.isFile) {
            return JSONObject()
                .put("proxy_mode", "none")
                .put("dns_mode", "none")
                .put("default_node", JSONObject.NULL)
        }
        return JSONObject(f.readText())
    }

    private fun saveSettings(obj: JSONObject) {
        settingsFile().writeText(obj.toString(2))
    }

    private fun startVpn() {
        val prep = VpnService.prepare(ctx)
        if (prep != null) {
            prep.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            ctx.startActivity(prep)
        }
        ctx.startForegroundService(Intent(ctx, UxpVpnService::class.java))
    }

    private fun stopVpn() {
        ctx.startService(
            Intent(ctx, UxpVpnService::class.java).setAction(UxpVpnService.ACTION_STOP),
        )
    }

    private fun json(code: Int, obj: JSONObject): Triple<Int, String, ByteArray> =
        Triple(code, "application/json; charset=utf-8", obj.toString().toByteArray())

    private fun json(code: Int, arr: JSONArray): Triple<Int, String, ByteArray> =
        Triple(code, "application/json; charset=utf-8", arr.toString().toByteArray())

    private fun writeResponse(out: OutputStream, code: Int, ctype: String, body: ByteArray) {
        val reason = when (code) {
            200 -> "OK"
            501 -> "Not Implemented"
            500 -> "Error"
            else -> "OK"
        }
        val head = "HTTP/1.1 $code $reason\r\n" +
            "Content-Type: $ctype\r\n" +
            "Content-Length: ${body.size}\r\n" +
            "Access-Control-Allow-Origin: *\r\n" +
            "Connection: close\r\n\r\n"
        out.write(head.toByteArray())
        out.write(body)
        out.flush()
    }

    companion object {
        private const val TAG = "LocalApiServer"
    }
}
