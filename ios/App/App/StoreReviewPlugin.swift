import Capacitor
import StoreKit
import UIKit

/// The App Store's own star card. iOS decides whether it shows (at most three times a year, never
/// in TestFlight) and tells nobody. When the app asks is the web app's to say (src/lib/reviewAsk.ts).
///
/// JS (src/lib/storeReview.ts):
/// - `ask()` → `{ asked }`: the card was requested in the scene in front, or there was none.
@objc(StoreReviewPlugin)
public class StoreReviewPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "StoreReviewPlugin"
    public let jsName = "BwStoreReview"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "ask", returnType: CAPPluginReturnPromise)
    ]

    @objc func ask(_ call: CAPPluginCall) {
        Task { @MainActor [weak self] in
            guard let scene = self?.bridge?.viewController?.view.window?.windowScene,
                  scene.activationState == .foregroundActive else {
                call.resolve(["asked": false])
                return
            }
            if #available(iOS 16.0, *) {
                AppStore.requestReview(in: scene)
            } else {
                SKStoreReviewController.requestReview(in: scene)
            }
            call.resolve(["asked": true])
        }
    }
}
