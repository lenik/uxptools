import Foundation

/// Thin Swift wrapper around libxray C ABI (runtime/ios/include/xray.h).
enum XrayBridge {
    private static var stubRunning = false

    static func version() -> String {
        #if canImport(Darwin) && !targetEnvironment(simulator) && false
        // Linked against libxray.a when packaged:
        // return String(cString: xray_version())
        #endif
        return stubVersion()
    }

    static func start(configURL: URL) -> Bool {
        guard FileManager.default.fileExists(atPath: configURL.path) else { return false }
        #if false
        let rc = configURL.path.withCString { xray_start($0) }
        return rc == 0
        #else
        stubRunning = true
        return true
        #endif
    }

    static func stop() {
        #if false
        xray_stop()
        #else
        stubRunning = false
        #endif
    }

    static func running() -> Bool {
        #if false
        return xray_running() != 0
        #else
        return stubRunning
        #endif
    }

    private static func stubVersion() -> String { "stub" }
}
