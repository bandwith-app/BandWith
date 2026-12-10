import AuthenticationServices
import Capacitor
import CryptoKit
import UIKit

/// Sign in with Apple through the system sheet (Face ID, the device's own
/// Apple Account), instead of Apple's web page in an in-app browser.
///
/// App Review saw that browser stay blank on iPad (Guideline 2.1(a),
/// December 2026): on iPadOS 27 a Safari view in a popover never draws its page.
///
/// JS (src/lib/appleSignIn.ts): `BwAppleSignIn.signIn()` resolves
/// `{ cancelled: true }` when the person closes the sheet, or
/// `{ cancelled: false, identityToken, nonce, givenName, familyName }`.
/// - Apple gets the SHA-256 of `nonce` and signs it into the token; the auth
///   server checks the token against the plain `nonce`, so a token captured
///   elsewhere can't be used here.
/// - Apple sends the name only the first time a person uses BandWith.
@objc(AppleSignInPlugin)
public class AppleSignInPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "AppleSignInPlugin"
    public let jsName = "BwAppleSignIn"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "signIn", returnType: CAPPluginReturnPromise),
    ]

    private var pending: CAPPluginCall?
    private var nonce = ""
    private var controller: ASAuthorizationController?

    @objc func signIn(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            // A second tap while the sheet is up: the first one answers.
            guard self.pending == nil else {
                call.resolve(["cancelled": true])
                return
            }
            guard let nonce = Self.randomNonce() else {
                call.reject("No secure random numbers")
                return
            }
            let request = ASAuthorizationAppleIDProvider().createRequest()
            request.requestedScopes = [.fullName, .email]
            request.nonce = Self.sha256(nonce)
            self.nonce = nonce
            self.pending = call
            let controller = ASAuthorizationController(authorizationRequests: [request])
            controller.delegate = self
            controller.presentationContextProvider = self
            self.controller = controller
            controller.performRequests()
        }
    }

    private func finish(_ answer: (CAPPluginCall) -> Void) {
        guard let call = pending else { return }
        pending = nil
        controller = nil
        nonce = ""
        answer(call)
    }

    private static func randomNonce() -> String? {
        var bytes = [UInt8](repeating: 0, count: 32)
        guard SecRandomCopyBytes(kSecRandomDefault, bytes.count, &bytes) == errSecSuccess else { return nil }
        return bytes.map { String(format: "%02x", $0) }.joined()
    }

    private static func sha256(_ text: String) -> String {
        SHA256.hash(data: Data(text.utf8)).map { String(format: "%02x", $0) }.joined()
    }
}

extension AppleSignInPlugin: ASAuthorizationControllerDelegate {
    public func authorizationController(controller: ASAuthorizationController, didCompleteWithAuthorization authorization: ASAuthorization) {
        guard let credential = authorization.credential as? ASAuthorizationAppleIDCredential,
              let data = credential.identityToken, let token = String(data: data, encoding: .utf8)
        else {
            finish { $0.reject("Apple returned no identity token") }
            return
        }
        let nonce = self.nonce
        finish {
            $0.resolve([
                "cancelled": false,
                "identityToken": token,
                "nonce": nonce,
                "givenName": credential.fullName?.givenName ?? "",
                "familyName": credential.fullName?.familyName ?? "",
            ])
        }
    }

    public func authorizationController(controller: ASAuthorizationController, didCompleteWithError error: Error) {
        if (error as? ASAuthorizationError)?.code == .canceled {
            finish { $0.resolve(["cancelled": true]) }
        } else {
            finish { $0.reject("Sign in with Apple failed", String((error as NSError).code), error) }
        }
    }
}

extension AppleSignInPlugin: ASAuthorizationControllerPresentationContextProviding {
    public func presentationAnchor(for controller: ASAuthorizationController) -> ASPresentationAnchor {
        bridge?.viewController?.view.window ?? ASPresentationAnchor()
    }
}
