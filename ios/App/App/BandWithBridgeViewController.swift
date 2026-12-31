import UIKit
import WebKit
import Capacitor
import UserNotifications
import QuickLook
import StoreKit

/// Capacitor's bridge, plus the display regions iOS reserves on this device,
/// exposed to the web app.
///
/// On iPhone Duo (iOS 27.1+) the camera, clock, battery and Wi-Fi sit in a
/// column along one edge of each display, and the inner display has a fold
/// (a "division" region). The web view stays full screen; the web app reads
/// these regions to keep its controls clear of the system column, to split
/// into two panes at a vertical fold, and to switch to Laptop pose at a
/// horizontal one. On other devices the regions are absent.
///
/// Web contract (see `src/lib/deviceRegions.ts` and `src/lib/posture.ts`):
/// - CSS vars on :root: `--bw-status-clear-x` (width of a trailing system
///   column, from the trailing edge), `--bw-status-clear-left` (width of a
///   leading one) and `--bw-status-clear-y` (the column's bottom).
/// - Attributes on :root: `data-bw-status-column`, `data-bw-status-edge`
///   (left | right | top | bottom) and `data-bw-fold`.
/// - `window.__bwRegions` with `status` (rect + `edge`), `division`,
///   `viewport`, `window` (the app window in screen coordinates), `screen`
///   (screen size, for Split View) and `hinge` (`status`: closed | partial |
///   open | unknown, `angle` in degrees), and a `bwregions` event on window
///   whenever they change.
/// - Keep awake: the page sets `data-bw-keep-awake="1"` on :root (or posts
///   to `webkit.messageHandlers.bwKeepAwake`) and the idle timer stays off
///   until it is removed.
/// - App badge: the page posts the unread count to
///   `webkit.messageHandlers.bwBadge`; the icon shows it, and 0 also clears
///   the delivered notifications from Notification Center.
/// - Privacy cover: the page posts whether the app lock is on to
///   `webkit.messageHandlers.bwPrivacyCover`; while on, the app switcher
///   shows the launch screen instead of the last screen (SceneDelegate).
final class BandWithBridgeViewController: CAPBridgeViewController, WKScriptMessageHandler {

    private static let readyMessage = "bwRegionsReady"
    private static let keepAwakeMessage = "bwKeepAwake"
    private static let badgeMessage = "bwBadge"
    private static let privacyMessage = "bwPrivacyCover"
    private var lastPayload: String?
    /// UIHingeInteraction (iOS 27.1+), typed as its protocol so the stored
    /// property needs no availability annotation.
    private var hingeInteraction: UIInteraction?
    /// Last hinge reading as a JSON fragment, or "null" when none.
    private var hingeJSON = "null"

    override func capacitorDidLoad() {
        super.capacitorDidLoad()
        // App-local plugins (not npm packages).
        bridge?.registerPluginInstance(StageBlePlugin())
        bridge?.registerPluginInstance(IrealForumPlugin())
        bridge?.registerPluginInstance(AudioOutputPlugin())
        bridge?.registerPluginInstance(ConnectionPlugin())
        bridge?.registerPluginInstance(AppleSignInPlugin())
        bridge?.registerPluginInstance(FileOpenerPlugin())
        bridge?.registerPluginInstance(StoreManagePlugin())
        bridge?.registerPluginInstance(MailPlugin())
        bridge?.registerPluginInstance(NoticesPlugin())
        bridge?.registerPluginInstance(StoreReviewPlugin())
        for name in [UIResponder.keyboardWillChangeFrameNotification, UIResponder.keyboardWillHideNotification] {
            NotificationCenter.default.addObserver(self, selector: #selector(keyboardChanged(_:)), name: name, object: nil)
        }
        NotificationCenter.default.addObserver(self, selector: #selector(keyboardGone), name: UIResponder.keyboardDidHideNotification, object: nil)
        NotificationCenter.default.addObserver(self, selector: #selector(cameToFront), name: UIApplication.didBecomeActiveNotification, object: nil)
        // Capacitor installs its own user content controller while building
        // the web view, so ours is added here, once that is done.
        guard let controller = webView?.configuration.userContentController else { return }
        controller.add(WeakScriptMessageHandler(self), name: Self.readyMessage)
        controller.add(WeakScriptMessageHandler(self), name: Self.keepAwakeMessage)
        controller.add(WeakScriptMessageHandler(self), name: Self.badgeMessage)
        controller.add(WeakScriptMessageHandler(self), name: Self.privacyMessage)
        controller.addUserScript(WKUserScript(source: Self.bootstrapScript, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        installHingeObserver()
    }

    private var hasAppeared = false

    override func viewDidAppear(_ animated: Bool) {
        // The StatusBar plugin puts the launch colour (white icons) back every time this view comes back from a
        // full-screen page (PDF preview, in-app browser, camera): the colour the app had is put back after it.
        let style = statusBarStyle
        super.viewDidAppear(animated)
        // The plugin sets it on the next turn of the main queue, so ours is queued behind.
        if hasAppeared { DispatchQueue.main.async { [weak self] in self?.setStatusBarStyle(style) } }
        hasAppeared = true
    }

    /// The on-screen keyboard, in screen points, while it is up.
    private var keyboardFrame: CGRect?

    @objc private func keyboardChanged(_ note: Notification) {
        keyboardFrame = note.name == UIResponder.keyboardWillHideNotification
            ? nil : note.userInfo?[UIResponder.keyboardFrameEndUserInfoKey] as? CGRect
        // The Keyboard plugin resizes a moment later, with a height it may have kept from another window size.
        if keyboardFrame != nil {
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.8) { [weak self] in self?.fillWindow() }
        }
    }

    /// Only once it is down: while it goes, the Keyboard plugin is the one that resizes, and nothing jumps.
    @objc private func keyboardGone() {
        keyboardFrame = nil
        fillWindow()
    }

    /// A size change made while the app was away is put right as it comes back.
    @objc private func cameToFront() {
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) { [weak self] in self?.fillWindow() }
    }

    /// An iPad window: the StatusBar plugin resets the web view on every size change, moved down by the screen's
    /// status bar (a black strip above the page) and as tall as the window, under a keyboard that stayed up. The
    /// offset goes. The page fills the window; only a docked keyboard that is up puts its bottom edge at the keyboard's
    /// top, as the Keyboard plugin means it.
    private func fillWindow() {
        guard traitCollection.userInterfaceIdiom == .pad, let web = webView, let window = web.window,
              let screen = window.windowScene?.screen else { return }
        var bottom = window.bounds.maxY
        // A docked keyboard only (a floating one covers nothing for good): as wide as the window or wider, and
        // reaching its bottom. Not the screen's width: in a window iPadOS can report the keyboard cut to the window.
        if let keyboard = keyboardFrame, keyboard.width >= window.bounds.width,
           window.convert(keyboard, from: screen.coordinateSpace).maxY >= window.bounds.maxY - 1 {
            let top = window.convert(keyboard, from: screen.coordinateSpace).minY
            if top > 0 { bottom = min(window.bounds.maxY, top) }
        }
        let frame = CGRect(x: web.frame.minX, y: 0, width: web.frame.width, height: bottom)
        if web.frame != frame { web.frame = frame }
    }

    /// The room the window's close and resize buttons take at the top, in an iPad window; 0 full screen and elsewhere.
    private func windowControlsTop() -> Int {
        guard #available(iOS 26.0, *), traitCollection.userInterfaceIdiom == .pad, let window = view.window,
              window.bounds.size != window.screen.bounds.size else { return 0 }
        return Int(view.edgeInsets(for: .safeArea(cornerAdaptation: .vertical)).top.rounded(.up))
    }

    override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        publishRegions(force: false)
    }

    override func viewWillTransition(to size: CGSize, with coordinator: UIViewControllerTransitionCoordinator) {
        super.viewWillTransition(to: size, with: coordinator)
        // Split View resizes and rotations change the window frame.
        coordinator.animate(alongsideTransition: nil) { [weak self] _ in
            self?.publishRegions(force: false)
        }
        // The plugin moves the web view 0.1 s after this.
        for delay in [0.2, 0.7] {
            DispatchQueue.main.asyncAfter(deadline: .now() + delay) { [weak self] in
                self?.fillWindow()
                self?.publishRegions(force: false)
            }
        }
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        switch message.name {
        case Self.readyMessage:
            // The page (re)loaded and installed its receiver: send current
            // state, and drop any keep-awake left by the previous page.
            UIApplication.shared.isIdleTimerDisabled = false
            publishRegions(force: true)
        case Self.keepAwakeMessage:
            UIApplication.shared.isIdleTimerDisabled = Self.flag(message.body)
        case Self.badgeMessage:
            Self.setBadge((message.body as? NSNumber)?.intValue ?? 0)
        case Self.privacyMessage:
            PrivacyCover.enabled = Self.flag(message.body)
        default:
            break
        }
    }

    /// The number on the app icon. Pushes set it from the server; the app
    /// brings it back in line once notifications are read or deleted.
    private static func setBadge(_ count: Int) {
        let center = UNUserNotificationCenter.current()
        let n = max(0, count)
        if #available(iOS 16.0, *) {
            center.setBadgeCount(n) { _ in }
        } else {
            DispatchQueue.main.async { UIApplication.shared.applicationIconBadgeNumber = n }
        }
        if n == 0 { center.removeAllDeliveredNotifications() }
    }

    private static func flag(_ body: Any) -> Bool {
        if let n = body as? NSNumber { return n.boolValue }
        if let s = body as? String { return s == "1" || s == "true" || s == "on" }
        return false
    }

    // MARK: - Hinge

    private func installHingeObserver() {
        guard hingeInteraction == nil else { return }
        if #available(iOS 27.1, *) {
            let interaction = UIHingeInteraction { [weak self] _, update in
                guard let self else { return }
                if let hinge = update.hinge {
                    let status: String
                    switch hinge.status {
                    case .closed: status = "closed"
                    case .partiallyOpen: status = "partial"
                    case .fullyOpen: status = "open"
                    case .unknown: status = "unknown"
                    @unknown default: status = "unknown"
                    }
                    let degrees = hinge.angle * 180 / .pi
                    let angle = degrees.isFinite ? String(Int(degrees.rounded())) : "null"
                    self.hingeJSON = "{\"status\":\"\(status)\",\"angle\":\(angle)}"
                } else {
                    // Left a hierarchy that provides hinge updates.
                    self.hingeJSON = "null"
                }
                self.publishRegions(force: false)
            }
            view.addInteraction(interaction)
            hingeInteraction = interaction
        }
    }

    // MARK: - Regions

    private enum Edge: String { case left, right, top, bottom }

    private func publishRegions(force: Bool) {
        let bounds = view.bounds
        var status: CGRect?
        var statusEdge: Edge?
        var division: CGRect?

        if #available(iOS 27.1, *) {
            // Union the occlusion regions per edge, then keep the largest:
            // that is the system column. A centred camera cutout matches no
            // edge (the safe area already covers it).
            // An iPad has no side system column: in landscape iPadOS reports
            // its status strip as a narrow full-height band on the left,
            // which must not turn into the Duo rail. Only a top/bottom strip
            // counts there.
            let isPad = traitCollection.userInterfaceIdiom == .pad
            var byEdge: [Edge: CGRect] = [:]
            for region in view.reservedRegions(kind: .occlusion) where region.isActive {
                guard let edge = Self.edge(of: region.frame, in: bounds) else { continue }
                if isPad && (edge == .left || edge == .right) { continue }
                byEdge[edge] = byEdge[edge].map { $0.union(region.frame) } ?? region.frame
            }
            if let best = byEdge.max(by: { $0.value.width * $0.value.height < $1.value.width * $1.value.height }) {
                status = best.value
                statusEdge = best.key
            }
            for region in view.reservedRegions(kind: .division) where region.isActive {
                division = division.map { $0.union(region.frame) } ?? region.frame
            }
        }

        func rect(_ r: CGRect?) -> String {
            guard let r, r.minX.isFinite, r.minY.isFinite, r.width.isFinite, r.height.isFinite else { return "null" }
            return "{\"x\":\(Int(r.minX.rounded(.down))),\"y\":\(Int(r.minY.rounded(.down))),\"w\":\(Int(r.width.rounded(.up))),\"h\":\(Int(r.height.rounded(.up)))}"
        }
        var statusJSON = rect(status)
        if let edge = statusEdge, statusJSON != "null" {
            statusJSON = String(statusJSON.dropLast()) + ",\"edge\":\"\(edge.rawValue)\"}"
        }

        // The app window against the screen: narrower means Split View.
        var windowJSON = "null"
        var screenJSON = "null"
        if let window = view.window, let screen = window.windowScene?.screen {
            let frame = window.convert(window.bounds, to: screen.coordinateSpace)
            windowJSON = rect(frame)
            let sb = screen.bounds
            screenJSON = "{\"w\":\(Int(sb.width.rounded())),\"h\":\(Int(sb.height.rounded()))}"
        }

        let payload = "{\"status\":\(statusJSON),\"division\":\(rect(division)),\"viewport\":{\"w\":\(Int(bounds.width)),\"h\":\(Int(bounds.height))},\"window\":\(windowJSON),\"screen\":\(screenJSON),\"windowTop\":\(windowControlsTop()),\"hinge\":\(hingeJSON)}"

        guard force || payload != lastPayload else { return }
        lastPayload = payload
        webView?.evaluateJavaScript("window.__bwApplyRegions && window.__bwApplyRegions(\(payload));", completionHandler: nil)
    }

    /// The edge a reserved region hugs, or nil when it hugs none (or sits
    /// centred on it, like a camera cutout).
    private static func edge(of frame: CGRect, in bounds: CGRect) -> Edge? {
        // The trailing column, exactly as before: touches the right edge and
        // lies wholly in the right half.
        if frame.maxX >= bounds.maxX - 1 && frame.minX > bounds.midX { return .right }
        if frame.minX <= bounds.minX + 1 && frame.maxX < bounds.midX && frame.height >= frame.width { return .left }
        // Top and bottom bands must also start in a corner, so a centred
        // cutout along the top is never taken for a column.
        let inCorner = frame.minX <= bounds.minX + 1 || frame.maxX >= bounds.maxX - 1
        if frame.minY <= bounds.minY + 1 && frame.maxY < bounds.midY && frame.width > frame.height && inCorner { return .top }
        if frame.maxY >= bounds.maxY - 1 && frame.minY > bounds.midY && frame.width > frame.height && inCorner { return .bottom }
        return nil
    }

    /// Installs the receiver before the app's own scripts run, with neutral
    /// defaults, then asks native for the real values once the DOM exists.
    private static let bootstrapScript = """
    (function () {
      var root = document.documentElement;
      function apply(r) {
        window.__bwRegions = r;
        var vw = (r.viewport && r.viewport.w) || window.innerWidth;
        var s = r.status;
        var edge = s ? (s.edge || 'right') : null;
        root.style.setProperty('--bw-status-clear-x', s && edge === 'right' ? Math.max(0, vw - s.x) + 'px' : '0px');
        root.style.setProperty('--bw-status-clear-left', s && edge === 'left' ? Math.max(0, s.x + s.w) + 'px' : '0px');
        root.style.setProperty('--bw-status-clear-y', s && edge !== 'bottom' ? (s.y + s.h) + 'px' : '0px');
        root.toggleAttribute('data-bw-status-column', !!s);
        if (edge) root.setAttribute('data-bw-status-edge', edge); else root.removeAttribute('data-bw-status-edge');
        root.toggleAttribute('data-bw-fold', !!r.division);
        root.style.setProperty('--bw-window-top', (r.windowTop || 0) + 'px');
        window.dispatchEvent(new CustomEvent('bwregions', { detail: r }));
      }
      window.__bwApplyRegions = apply;
      root.style.setProperty('--bw-status-clear-x', '0px');
      root.style.setProperty('--bw-status-clear-left', '0px');
      root.style.setProperty('--bw-status-clear-y', '0px');
      function postKeepAwake() {
        try {
          window.webkit.messageHandlers.\(BandWithBridgeViewController.keepAwakeMessage).postMessage(root.getAttribute('data-bw-keep-awake') === '1');
        } catch (e) {}
      }
      new MutationObserver(postKeepAwake).observe(root, { attributes: true, attributeFilter: ['data-bw-keep-awake'] });
      document.addEventListener('DOMContentLoaded', function () {
        window.webkit.messageHandlers.\(BandWithBridgeViewController.readyMessage).postMessage('ready');
        // Native clears keep-awake on ready; restate it in case the app
        // already asked before this point (messages arrive in order).
        postKeepAwake();
      });
    })();
    """
}

/// WKUserContentController retains its handlers; this breaks the cycle.
private final class WeakScriptMessageHandler: NSObject, WKScriptMessageHandler {
    weak var target: WKScriptMessageHandler?
    init(_ target: WKScriptMessageHandler) { self.target = target }
    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        target?.userContentController(controller, didReceive: message)
    }
}

/// Opens a file the app made (a quote, contract or rider PDF) in Quick Look:
/// the page itself, with the system's share button to save or send it.
///
/// JS (src/lib/nativeFiles.ts, openFile): `open({ path })`, the file:// URL
/// Filesystem.writeFile returned for a file in the app's caches. Rejects
/// with NOT_FOUND (no such file, or outside the caches) or NO_APP; the page
/// then hands the file to the share sheet instead.
/// Kept in this file (already in the Xcode target) like the other app-local
/// plugins' registration.
@objc(FileOpenerPlugin)
public class FileOpenerPlugin: CAPPlugin, CAPBridgedPlugin, QLPreviewControllerDataSource {
    public let identifier = "FileOpenerPlugin"
    public let jsName = "BwFileOpener"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "open", returnType: CAPPluginReturnPromise),
    ]

    private var fileURL: URL?

    @objc func open(_ call: CAPPluginCall) {
        let path = call.getString("path") ?? ""
        let url = URL(string: path).flatMap { $0.isFileURL ? $0 : nil } ?? URL(fileURLWithPath: path)
        let caches = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask).first?.standardizedFileURL.path ?? ""
        let file = url.standardizedFileURL
        guard !path.isEmpty, !caches.isEmpty, file.path.hasPrefix(caches + "/"),
              FileManager.default.fileExists(atPath: file.path) else {
            call.reject("File not found", "NOT_FOUND")
            return
        }
        DispatchQueue.main.async { [weak self] in
            guard let self, let presenter = self.bridge?.viewController else {
                call.reject("No app can open this file", "NO_APP")
                return
            }
            guard QLPreviewController.canPreview(file as QLPreviewItem) else {
                call.reject("No app can open this file", "NO_APP")
                return
            }
            self.fileURL = file
            let preview = QLPreviewController()
            preview.dataSource = self
            var top = presenter
            while let next = top.presentedViewController { top = next }
            top.present(preview, animated: true)
            call.resolve()
        }
    }

    public func numberOfPreviewItems(in controller: QLPreviewController) -> Int {
        fileURL == nil ? 0 : 1
    }

    public func previewController(_ controller: QLPreviewController, previewItemAt index: Int) -> QLPreviewItem {
        (fileURL ?? URL(fileURLWithPath: "/")) as QLPreviewItem
    }
}

/// The App Store's Manage subscription, as StoreKit's own sheet inside the
/// app (AppStore.showManageSubscriptions, iOS 15+).
///
/// The App Store account page lists only real subscriptions: a TestFlight or
/// sandbox one is missing there, so it could not be changed (TestFlight
/// 202612071403). The sheet shows those too.
///
/// JS (src/lib/storeManage.ts, openStoreManage): `show()` resolves when the
/// sheet is closed, so the page reads the plan again; it rejects with
/// NO_SCENE or FAILED and the page opens the account page instead.
/// Kept in this file (already in the Xcode target) like FileOpenerPlugin.
@objc(StoreManagePlugin)
public class StoreManagePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "StoreManagePlugin"
    public let jsName = "BwStoreManage"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "show", returnType: CAPPluginReturnPromise),
    ]

    @objc func show(_ call: CAPPluginCall) {
        DispatchQueue.main.async { [weak self] in
            guard let scene = self?.bridge?.viewController?.view.window?.windowScene else {
                call.reject("No window to show the sheet in", "NO_SCENE")
                return
            }
            Task { @MainActor in
                do {
                    try await AppStore.showManageSubscriptions(in: scene)
                    call.resolve()
                } catch {
                    call.reject("Could not show Manage subscription: \(error.localizedDescription)", "FAILED")
                }
            }
        }
    }
}

/// "Open mail" on the sign-up code page: the mail apps on this device, and the
/// one chosen opened on its inbox (`message:` for Mail; the usual mail link
/// would start a new message). Each scheme is declared in Info.plist
/// (LSApplicationQueriesSchemes), or iOS always answers that it isn't there.
///
/// JS (src/lib/openMail.ts):
/// - `apps()` → `{ apps: [{ id, name }] }`, only those installed.
/// - `open({ id })` → `{ opened }`.
/// Kept in this file (already in the Xcode target) like FileOpenerPlugin.
@objc(MailPlugin)
public class MailPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "MailPlugin"
    public let jsName = "BwMail"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "apps", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "open", returnType: CAPPluginReturnPromise),
    ]

    private struct MailApp {
        let id: String
        let name: String
        let scheme: String
        var url: URL? { URL(string: scheme + "://") }
    }

    private let known = [
        MailApp(id: "mail", name: "Mail", scheme: "message"),
        MailApp(id: "gmail", name: "Gmail", scheme: "googlegmail"),
        MailApp(id: "outlook", name: "Outlook", scheme: "ms-outlook"),
    ]

    @objc func apps(_ call: CAPPluginCall) {
        DispatchQueue.main.async { [weak self] in
            let here = (self?.known ?? []).filter { app in
                app.url.map { UIApplication.shared.canOpenURL($0) } ?? false
            }
            call.resolve(["apps": here.map { ["id": $0.id, "name": $0.name] }])
        }
    }

    @objc func open(_ call: CAPPluginCall) {
        let id = call.getString("id")
        DispatchQueue.main.async { [weak self] in
            guard let url = self?.known.first(where: { $0.id == id })?.url else {
                call.resolve(["opened": false])
                return
            }
            UIApplication.shared.open(url, options: [:]) { call.resolve(["opened": $0]) }
        }
    }
}

/// The notifications of this app still in Notification Center, one by one, so those about something
/// already read leave it (src/lib/services/shadeNotices.ts). The push plugin's own calls answer only
/// after Apple has answered the registration: never with no signal.
///
/// JS:
/// - `list()` → `{ notifications: [{ id, data }] }`, `data` the ids the push carried.
/// - `remove({ ids })`.
/// Kept in this file (already in the Xcode target) like FileOpenerPlugin.
@objc(NoticesPlugin)
public class NoticesPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "NoticesPlugin"
    public let jsName = "BwNotices"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "list", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "remove", returnType: CAPPluginReturnPromise),
    ]
    private static let ids = ["notification_id", "chat_id", "chatId"]

    @objc func list(_ call: CAPPluginCall) {
        UNUserNotificationCenter.current().getDeliveredNotifications { delivered in
            let out: [[String: Any]] = delivered.map { shown in
                let about = shown.request.content.userInfo
                var data: [String: Any] = [:]
                for key in Self.ids { if let value = about[key] as? String { data[key] = value } }
                return ["id": shown.request.identifier, "data": data]
            }
            call.resolve(["notifications": out])
        }
    }

    @objc func remove(_ call: CAPPluginCall) {
        let ids = call.getArray("ids", String.self) ?? []
        UNUserNotificationCenter.current().removeDeliveredNotifications(withIdentifiers: ids)
        call.resolve()
    }
}
