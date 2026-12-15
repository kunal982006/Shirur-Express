// Asks customers in the Android / iPhone app to turn on notifications (offers and order updates).
// Shown at most once every 3 days, only when notifications are off. Customers get normal
// notifications with the phone's own tone; order "rings" are only for staff.
import { useEffect, useState } from "react";
import { useLocation } from "wouter";
import { Bell } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/use-auth";
import { iosPushPermission, isIosApp, requestIosPush } from "@/components/IosPushSync";

const SNOOZE_KEY = "notif-prompt-snoozed-until";
const SNOOZE_MS = 3 * 24 * 60 * 60 * 1000;
// Change this to ask once more everyone whose notifications are off, even if snoozed.
const CAMPAIGN = "2026-12-15";
const CAMPAIGN_KEY = "notif-prompt-campaign-shown";
const HIDDEN_ON = ["/checkout", "/order-success", "/admin", "/provider", "/delivery-partner", "/rider", "/runner", "/login", "/signup"];

const androidBridge = () => (typeof window !== "undefined" ? (window as any).AndroidApp : undefined);

type Platform = "android" | "ios";
type State = "prompt" | "denied";

async function notificationState(): Promise<{ platform: Platform; state: State } | null> {
  const bridge = androidBridge();
  if (bridge && typeof bridge.isNotificationPermissionGranted === "function") {
    if (bridge.isNotificationPermissionGranted()) return null;
    return { platform: "android", state: "prompt" };
  }
  if (isIosApp()) {
    const perm = await iosPushPermission();
    return perm === "granted" ? null : { platform: "ios", state: perm };
  }
  return null; // website: no app notifications
}

function snoozed(): boolean {
  try {
    if (localStorage.getItem(CAMPAIGN_KEY) !== CAMPAIGN) return false; // one fresh ask per campaign
    return Number(localStorage.getItem(SNOOZE_KEY) || 0) > Date.now();
  } catch { return false; }
}
function snooze() {
  try { localStorage.setItem(SNOOZE_KEY, String(Date.now() + SNOOZE_MS)); } catch { /* private mode */ }
}

export function NotificationPrompt() {
  const { user } = useAuth();
  const [location] = useLocation();
  const [info, setInfo] = useState<{ platform: Platform; state: State } | null>(null);
  const [open, setOpen] = useState(false);
  const [showSteps, setShowSteps] = useState(false);

  const eligible = !!user?.id && user.role === "customer" && !HIDDEN_ON.some((p) => location.startsWith(p));

  useEffect(() => {
    if (!eligible || snoozed()) return;
    let cancelled = false;
    // Let the screen settle first.
    let timer: ReturnType<typeof setTimeout>;
    const ask = async () => {
      // Don't stack on top of the "new update" popup: wait until it is closed.
      if ((window as any).__appUpdatePopupOpen) { timer = setTimeout(ask, 2500); return; }
      const current = await notificationState().catch(() => null);
      if (!cancelled && current) {
        try { localStorage.setItem(CAMPAIGN_KEY, CAMPAIGN); } catch { /* private mode */ }
        setInfo(current);
        setShowSteps(false);
        setOpen(true);
      }
    };
    timer = setTimeout(ask, 4000);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [eligible, user?.id]);

  const close = () => { snooze(); setOpen(false); };

  const turnOn = async () => {
    if (!info) return;
    if (info.platform === "ios") {
      if (info.state === "prompt") {
        await requestIosPush().catch(() => false);
        close();
        return;
      }
      setShowSteps(true); // denied before: only the Settings app can turn it back on
      return;
    }
    const bridge = androidBridge();
    // Newer app versions open just the notification permission / settings.
    if (typeof bridge?.requestNotificationPermission === "function") {
      bridge.requestNotificationPermission();
      close();
      return;
    }
    // Older versions: their permission request also opens a staff-only screen on Android 14+,
    // so only use it when that screen is not needed; otherwise explain the Settings steps.
    if (typeof bridge?.isFullScreenIntentGranted === "function" && bridge.isFullScreenIntentGranted()
      && typeof bridge?.requestSystemPermissions === "function") {
      bridge.requestSystemPermissions();
      close();
      return;
    }
    setShowSteps(true);
  };

  if (!info) return null;
  const steps = info.platform === "ios"
    ? "iPhone Settings → Shirur Express → Notifications → Allow Notifications"
    : "Phone Settings → Apps → Shirur Express → Notifications → On";

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) close(); }}>
      <DialogContent className="max-w-sm">
        <DialogHeader className="items-center text-center">
          <div className="mx-auto mb-2 flex h-14 w-14 items-center justify-center rounded-full bg-orange-100">
            <Bell className="h-7 w-7 text-orange-600" />
          </div>
          <DialogTitle>Turn on notifications</DialogTitle>
          <DialogDescription>
            Get your order status, delivery time and the best offers in Shirur. No spam, only useful updates.
          </DialogDescription>
        </DialogHeader>
        {showSteps ? (
          <div className="rounded-xl bg-slate-50 p-3 text-sm text-slate-700">
            Notifications are off for this app. To turn them on:
            <p className="mt-1 font-semibold">{steps}</p>
          </div>
        ) : null}
        <div className="grid gap-2">
          {!showSteps && <Button className="h-11" onClick={turnOn}>Turn on</Button>}
          <Button variant="ghost" onClick={close}>{showSteps ? "OK" : "Maybe later"}</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
