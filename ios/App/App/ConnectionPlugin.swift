import Capacitor
import Network

/// What the device is connected with, for "Wi-Fi only" (Settings → Offline & live): the web view on
/// iOS doesn't say it, so what downloads by itself went on mobile data.
///
/// `metered` is the system's own word for "this costs data" (NWPath.isExpensive): mobile data and a
/// personal hotspot, which is otherwise plain Wi-Fi. No permission is asked and nothing is recorded.
///
/// JS (src/lib/connection.ts):
/// - `current()` → `{ type, metered }`, type one of wifi (cable too) | cellular | none | unknown.
/// - `change` event with the same shape when the connection changes.
/// - `room()` → `{ bytes }`: what the device can still store (src/lib/deviceRoom.ts). A download that
///   didn't land doesn't say why; a full device is said as that.
@objc(ConnectionPlugin)
public class ConnectionPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "ConnectionPlugin"
    public let jsName = "BwConnection"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "current", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "room", returnType: CAPPluginReturnPromise),
    ]

    private let monitor = NWPathMonitor()
    // Both on the main queue only.
    private var last: [String: Any]?
    private var waiting: [CAPPluginCall] = []

    override public func load() {
        monitor.pathUpdateHandler = { [weak self] path in
            guard let self else { return }
            let now = Self.state(path)
            self.last = now
            self.waiting.forEach { $0.resolve(now) }
            self.waiting = []
            self.notifyListeners("change", data: now)
        }
        monitor.start(queue: .main)
    }

    deinit {
        monitor.cancel()
    }

    /// Answered once the system has said it the first time (moments after the app opens).
    @objc func current(_ call: CAPPluginCall) {
        DispatchQueue.main.async { [weak self] in
            guard let self else { return call.reject("closed") }
            if let last = self.last { call.resolve(last) } else { self.waiting.append(call) }
        }
    }

    @objc func room(_ call: CAPPluginCall) {
        let home = URL(fileURLWithPath: NSHomeDirectory())
        guard let bytes = try? home.resourceValues(forKeys: [.volumeAvailableCapacityForImportantUsageKey]).volumeAvailableCapacityForImportantUsage else {
            return call.reject("not said")
        }
        call.resolve(["bytes": NSNumber(value: bytes)])
    }

    private static func state(_ path: NWPath) -> [String: Any] {
        ["type": type(path), "metered": path.status == .satisfied && path.isExpensive]
    }

    private static func type(_ path: NWPath) -> String {
        guard path.status == .satisfied else { return "none" }
        if path.usesInterfaceType(.cellular) { return "cellular" }
        if path.usesInterfaceType(.wifi) || path.usesInterfaceType(.wiredEthernet) { return "wifi" }
        return "unknown"
    }
}
