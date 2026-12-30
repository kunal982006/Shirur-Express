import Foundation
import AppTrackingTransparency
import Capacitor
import FacebookCore
import UIKit

/// Sends the website's Meta Ads events (add to cart, checkout, purchase…) through the Facebook SDK.
///
/// The website uses Meta Pixel names; the app SDK calls the same standard events and parameters
/// something else. Untranslated, Meta counts them as custom events. Mirrors logFacebookEvent /
/// logFacebookPurchase in android-app/.../MainActivity.kt.
///
/// JS name: "MetaEvents" (see client/src/lib/facebook-pixel.ts).
@objc(MetaEventsPlugin)
public class MetaEventsPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "MetaEventsPlugin"
    public let jsName = "MetaEvents"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "logEvent", returnType: CAPPluginReturnPromise),
    ]

    private static let eventNames: [String: AppEvents.Name] = [
        "AddPaymentInfo": .addedPaymentInfo,
        "AddToCart": .addedToCart,
        "AddToWishlist": .addedToWishlist,
        "CompleteRegistration": .completedRegistration,
        "InitiateCheckout": .initiatedCheckout,
        "Search": .searched,
        "ViewContent": .viewedContent,
    ]

    private static let parameterNames: [String: AppEvents.ParameterName] = [
        "content_ids": .contentID,
        "content_type": .contentType,
        "contents": .content,
        "currency": .currency,
        "num_items": .numItems,
        "search_string": .searchString,
    ]

    @objc func logEvent(_ call: CAPPluginCall) {
        guard let name = call.getString("name"), !name.isEmpty else {
            call.reject("Event name is missing.")
            return
        }
        let params = call.getObject("params") ?? [:]
        let value = (params["value"] as? NSNumber)?.doubleValue
        let parameters = Self.sdkParameters(params)

        DispatchQueue.main.async {
            if name == "Purchase", let value = value, let currency = params["currency"] as? String {
                AppEvents.shared.logPurchase(amount: value, currency: currency, parameters: parameters)
            } else {
                let event = Self.eventNames[name] ?? AppEvents.Name(name)
                if let value = value {
                    AppEvents.shared.logEvent(event, valueToSum: value, parameters: parameters)
                } else {
                    AppEvents.shared.logEvent(event, parameters: parameters)
                }
            }
            call.resolve()
        }
    }

    /// "value" is left out: it is passed as the event's own value. Lists are sent as JSON text.
    private static func sdkParameters(_ params: JSObject) -> [AppEvents.ParameterName: Any] {
        var result: [AppEvents.ParameterName: Any] = [:]
        for (key, value) in params where key != "value" {
            let name = parameterNames[key] ?? AppEvents.ParameterName(key)
            if let text = value as? String {
                result[name] = text
            } else if let number = value as? NSNumber {
                result[name] = number
            } else if JSONSerialization.isValidJSONObject(value),
                      let data = try? JSONSerialization.data(withJSONObject: value),
                      let json = String(data: data, encoding: .utf8) {
                result[name] = json
            }
        }
        return result
    }
}

/// Apple's "Allow app to track?" question, needed before Meta may use the advertising ID.
enum TrackingPermission {
    /// iOS shows the question once, and only while the app is active. If another permission popup
    /// is in the way it stays undecided, so this is called each time the app becomes active.
    static func askIfNeeded() {
        DispatchQueue.main.asyncAfter(deadline: .now() + 1) {
            guard UIApplication.shared.applicationState == .active,
                  ATTrackingManager.trackingAuthorizationStatus == .notDetermined else { return }
            ATTrackingManager.requestTrackingAuthorization { _ in }
        }
    }
}
