import NetworkExtension
import Foundation

/// Packet Tunnel Provider — loads libxray and applies runtime/xray.json.
/// Wire NETunnelProviderManager from the host app; link libxray.a on device builds.
class PacketTunnelProvider: NEPacketTunnelProvider {
    override func startTunnel(options: [String: NSObject]?, completionHandler: @escaping (Error?) -> Void) {
        let settings = NEPacketTunnelNetworkSettings(tunnelRemoteAddress: "127.0.0.1")
        settings.ipv4Settings = NEIPv4Settings(addresses: ["10.8.0.2"], subnetMasks: ["255.255.255.255"])
        settings.ipv4Settings?.includedRoutes = [NEIPv4Route.default()]
        settings.dnsSettings = NEDNSSettings(servers: ["1.1.1.1"])
        settings.mtu = 1500

        setTunnelNetworkSettings(settings) { error in
            if let error {
                completionHandler(error)
                return
            }
            let root = FileManager.default.containerURL(
                forSecurityApplicationGroupIdentifier: "group.net.bodz.uxp",
            ) ?? FileManager.default.temporaryDirectory
            let cfg = root.appendingPathComponent("runtime/xray.json")
            if !FileManager.default.fileExists(atPath: cfg.path) {
                try? Self.minimalConfig.write(to: cfg, atomically: true, encoding: .utf8)
            }
            _ = XrayBridge.start(configURL: cfg)
            completionHandler(nil)
        }
    }

    override func stopTunnel(with reason: NEProviderStopReason, completionHandler: @escaping () -> Void) {
        XrayBridge.stop()
        completionHandler()
    }

    private static let minimalConfig = """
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
