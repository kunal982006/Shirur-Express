import Foundation
import Capacitor
import WebKit

/// Lets Razorpay's web checkout open UPI apps (GPay, PhonePe, Paytm…) from the iPhone app.
///
/// With `webview_intent: true` (set by client/src/pages/checkout.tsx when this plugin is
/// present) Razorpay lists the installed UPI apps and, on tap, navigates the web view to the
/// app's URL scheme (e.g. `phonepe://pay?...`). WKWebView can't load those, so we hand them
/// to iOS. The schemes must also be listed under LSApplicationQueriesSchemes in Info.plist.
@objc(UPIPlugin)
public class UPIPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "UPIPlugin"
    public let jsName = "UPIPlugin"
    public let pluginMethods: [CAPPluginMethod] = []

    private static let upiSchemes: Set<String> = [
        "upi", "tez", "gpay", "phonepe", "paytmmp", "paytm", "credpay", "bhim", "mobikwik",
        "amazonpay", "in.fampay.app", "navi", "kiwi", "payzapp", "jupiter", "amicard", "icici",
        "popclubapp", "sbiyono", "myjio", "slice-upi", "hdbupi", "shriramone", "indusmobile",
        "kotakbank", "whatsapp",
    ]

    @objc public override func shouldOverrideLoad(_ navigationAction: WKNavigationAction) -> NSNumber? {
        guard let url = navigationAction.request.url,
              let scheme = url.scheme?.lowercased(),
              Self.upiSchemes.contains(scheme) else {
            return nil // Let Capacitor handle it
        }
        DispatchQueue.main.async {
            UIApplication.shared.open(url, options: [:]) { opened in
                if !opened { CAPLog.print("UPI app not installed for scheme: \(scheme)") }
            }
        }
        return NSNumber(value: true) // Cancel the web view load; iOS opened the app
    }
}
