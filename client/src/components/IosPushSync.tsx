// Registers the iOS app (Capacitor shell) for Apple push notifications so admins, restaurants,
// service providers and delivery partners get a ringing alert for new orders/bookings.
// The Android app does the same thing through window.AndroidApp.getFcmToken().
import { useEffect } from "react";
import { useLocation } from "wouter";
import { Capacitor } from "@capacitor/core";
import { PushNotifications } from "@capacitor/push-notifications";
import { useAuth } from "@/hooks/use-auth";
import api from "@/lib/api";

const isIosApp = () => Capacitor.isNativePlatform() && Capacitor.getPlatform() === "ios";

// This device's APNs token, once registered. Used to tell the server "the app is open, stop
// re-ringing this phone" (the server repeats rings every 30s until the order is accepted).
let deviceToken: string | null = null;
function ackRings() {
  if (!deviceToken) return;
  api.post("/users/push-ack", { token: deviceToken }).catch(() => {});
}

export function IosPushSync() {
  const { user } = useAuth();
  const [, setLocation] = useLocation();

  // Tapping a notification opens the dashboard the server asked for (navigateTo).
  // Tapping it, receiving a ring while the app is open, or bringing the app to the front all
  // count as "seen", so the server stops re-ringing this phone.
  useEffect(() => {
    if (!isIosApp()) return;
    const handles = [
      PushNotifications.addListener("pushNotificationActionPerformed", (action) => {
        ackRings();
        const target = action.notification?.data?.navigateTo;
        if (typeof target === "string" && target.startsWith("/")) setLocation(target);
      }),
      PushNotifications.addListener("pushNotificationReceived", () => ackRings()),
    ];
    const onVisible = () => { if (document.visibilityState === "visible") ackRings(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      handles.forEach((h) => h.then((x) => x.remove()));
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [setLocation]);

  // Everyone logged in gets a device token. Staff are asked for permission straight away (order
  // rings); customers are asked from the NotificationPrompt popup, and only get normal
  // notifications with the iPhone's default tone (the server never sends them a ring).
  const shouldRegister = isIosApp() && !!user?.id;
  const askNow = user?.role !== "customer";

  useEffect(() => {
    if (!shouldRegister) return;
    let cancelled = false;
    const listeners = [
      PushNotifications.addListener("registration", async ({ value }) => {
        if (cancelled || !value) return;
        deviceToken = value;
        try {
          await api.post("/users/fcm-token", { token: value });
          console.log("[iOS Push] Token saved:", value.substring(0, 12) + "...");
        } catch (err) {
          console.error("[iOS Push] Failed to save token:", err);
        }
      }),
      PushNotifications.addListener("registrationError", (err) => {
        console.error("[iOS Push] Registration failed:", err);
      }),
    ];

    (async () => {
      try {
        let perm = await PushNotifications.checkPermissions();
        if (askNow && (perm.receive === "prompt" || perm.receive === "prompt-with-rationale")) {
          perm = await PushNotifications.requestPermissions();
        }
        if (perm.receive === "granted" && !cancelled) await PushNotifications.register();
      } catch (err) {
        console.error("[iOS Push] Setup error:", err);
      }
    })();

    return () => {
      cancelled = true;
      listeners.forEach((l) => l.then((h) => h.remove()));
    };
  }, [shouldRegister, askNow, user?.id]);

  return null;
}

/** Notification permission on the iPhone app: "granted", "denied" or "prompt" (not asked yet). */
export async function iosPushPermission(): Promise<"granted" | "denied" | "prompt"> {
  const perm = await PushNotifications.checkPermissions();
  return perm.receive === "granted" ? "granted" : perm.receive === "denied" ? "denied" : "prompt";
}

/** Asks for notification permission (iPhone's own dialog) and registers the device if allowed. */
export async function requestIosPush(): Promise<boolean> {
  const perm = await PushNotifications.requestPermissions();
  if (perm.receive !== "granted") return false;
  await PushNotifications.register(); // the "registration" listener above saves the token
  return true;
}

export { isIosApp };
