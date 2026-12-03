import Foundation
import Network

/// Minimal localhost HTTP server for docs/api-native-v1.md (port 2499).
final class LocalApiServer {
    static let shared = LocalApiServer()
    private var listener: NWListener?
    let port: UInt16 = 2499
    var dataRoot: URL = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
        .appendingPathComponent("uxptools", isDirectory: true)

    func start() {
        try? FileManager.default.createDirectory(at: dataRoot, withIntermediateDirectories: true)
        do {
            let params = NWParameters.tcp
            listener = try NWListener(using: params, on: NWEndpoint.Port(rawValue: port)!)
            listener?.newConnectionHandler = { [weak self] conn in
                self?.accept(conn)
            }
            listener?.start(queue: .global(qos: .userInitiated))
            print("uxp API on 127.0.0.1:\(port)")
        } catch {
            print("API listen failed: \(error)")
        }
    }

    func stop() {
        listener?.cancel()
        listener = nil
    }

    private func accept(_ conn: NWConnection) {
        conn.start(queue: .global(qos: .userInitiated))
        conn.receive(minimumIncompleteLength: 1, maximumLength: 65536) { [weak self] data, _, _, _ in
            guard let self, let data, let req = String(data: data, encoding: .utf8) else {
                conn.cancel()
                return
            }
            let resp = self.route(req)
            conn.send(content: resp, completion: .contentProcessed { _ in conn.cancel() })
        }
    }

    private func route(_ raw: String) -> Data {
        let lines = raw.split(separator: "\r\n", omittingEmptySubsequences: false)
        guard let first = lines.first else { return http(400, "text/plain", "bad request") }
        let parts = first.split(separator: " ")
        guard parts.count >= 2 else { return http(400, "text/plain", "bad request") }
        let method = String(parts[0])
        let pathQ = String(parts[1])
        let path = String(pathQ.split(separator: "?").first ?? Substring(pathQ))

        if method == "GET" && path == "/api/health" {
            return json(200, ["ok": true, "native": true, "platform": "ios"])
        }
        if method == "GET" && path == "/api/about" {
            return json(200, [
                "name": "uxp-ios",
                "version": "1.1.4",
                "xray": XrayBridge.version(),
                "license": "AGPL-3+ (uxptools); Xray-core MPL-2.0",
            ])
        }
        if method == "GET" && path == "/api/instances" {
            return json(200, [
                "local": [["name": "uxplocal.1", "port_base": "5018", "target": "native"]],
                "remotes": [],
            ])
        }
        if method == "GET" && (path == "/api/mon" || path.hasPrefix("/api/mon/")) {
            let up = XrayBridge.running()
            let st: [String: Any] = [
                "name": "uxplocal.1",
                "mode": "ios",
                "channels": [],
                "health": [
                    "ok": up,
                    "complete": up,
                    "headline": up ? "VPN/Xray up" : "VPN/Xray down",
                ],
                "router": ["listening": up, "port": 10808],
            ]
            if path == "/api/mon" { return json(200, [st]) }
            return json(200, st)
        }
        if method == "GET" && path == "/api/sysproxy" {
            return json(200, [
                "enabled": XrayBridge.running(),
                "supported": true,
                "platform": "ios",
                "server": XrayBridge.running() ? "vpn" : NSNull(),
            ])
        }
        if method == "POST" && path == "/api/sysproxy" {
            // Packet tunnel start/stop is driven by the host app / NETunnelProviderManager.
            return json(200, ["ok": true, "enabled": XrayBridge.running()])
        }
        if method == "GET" && path == "/api/settings" {
            return json(200, loadSettings())
        }
        if path.hasPrefix("/api/") {
            return json(501, ["ok": false, "error": "not available on native v1"])
        }
        return http(200, "text/html; charset=utf-8", """
            <!doctype html><meta charset=utf-8><title>uxp</title>
            <p>uxp iOS API :\(port) — embed web/dist in the app bundle.</p>
            <script>window.uxpDesktop={platform:'ios',packaged:true,apiBase:'http://127.0.0.1:\(port)'}</script>
            """)
    }

    private func loadSettings() -> [String: Any] {
        let url = dataRoot.appendingPathComponent("client.json")
        guard let data = try? Data(contentsOf: url),
              let obj = try? JSONSerialization.jsonObject(with: data) as? [String: Any]
        else {
            return ["proxy_mode": "none", "dns_mode": "none", "default_node": NSNull()]
        }
        return obj
    }

    private func json(_ code: Int, _ obj: Any) -> Data {
        let data = (try? JSONSerialization.data(withJSONObject: obj)) ?? Data("{}".utf8)
        return http(code, "application/json; charset=utf-8", data)
    }

    private func http(_ code: Int, _ ctype: String, _ body: String) -> Data {
        http(code, ctype, Data(body.utf8))
    }

    private func http(_ code: Int, _ ctype: String, _ body: Data) -> Data {
        let reason = code == 200 ? "OK" : "Error"
        var head = "HTTP/1.1 \(code) \(reason)\r\nContent-Type: \(ctype)\r\n"
        head += "Content-Length: \(body.count)\r\nAccess-Control-Allow-Origin: *\r\nConnection: close\r\n\r\n"
        var out = Data(head.utf8)
        out.append(body)
        return out
    }
}
