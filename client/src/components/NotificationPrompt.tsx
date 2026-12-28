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
const HIDDEN_ON = ["/checkout", "/order-success", "/admin", "/manager", "/provider", "/delivery-partner", "/rider", "/runner", "/login", "/signup", "/join-technician"];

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
      {/* Own look: warm orange, a ringing bell and a sample of what they'll get. */}
      <DialogContent
        onOpenAutoFocus={(e) => e.preventDefault()}
        className="w-[calc(100%-2.5rem)] max-w-[21rem] grid-cols-1 gap-3 overflow-hidden rounded-[28px] border-0 [&>*]:min-w-0 bg-gradient-to-b from-orange-50 via-white to-white p-5 sm:rounded-[28px] data-[state=open]:!animate-[signup-pop_0.45s_cubic-bezier(0.34,1.56,0.64,1)]"
      >
        <DialogHeader className="items-center space-y-1 text-center">
          <div className="relative mx-auto mb-1 flex h-14 w-14 items-center justify-center rounded-full bg-gradient-to-br from-orange-400 to-rose-500 shadow-lg shadow-orange-200">
            <Bell className="h-7 w-7 animate-[bell-ring_1.6s_ease-in-out_0.4s_2] text-white" style={{ transformOrigin: "50% 10%" }} />
            <span className="absolute -right-0.5 -top-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-white text-[9px] font-black text-rose-600 shadow">1</span>
          </div>
          <DialogTitle className="text-lg font-extrabold">Don't miss a thing 🔔</DialogTitle>
          <DialogDescription className="text-[13px]">
            Order updates, delivery time and the best offers in Shirur. No spam.
          </DialogDescription>
        </DialogHeader>
        {!showSteps && (
          <div className="flex items-center gap-2.5 rounded-2xl border border-orange-100 bg-white p-2.5 shadow-sm">
            <img src="/shirur-express-logo.png" alt="" className="h-9 w-9 shrink-0 rounded-xl object-cover" />
            <div className="min-w-0 text-left">
              <p className="flex items-center gap-1 text-[11px] font-bold text-slate-900">Shirur Express <span className="font-normal text-slate-400">· now</span></p>
              <p className="truncate text-[12px] text-slate-600">Your biryani is on the way 🛵</p>
            </div>
          </div>
        )}
        {showSteps ? (
          <div className="rounded-2xl bg-orange-50 p-3 text-[13px] text-slate-700">
            Notifications are off for this app. To turn them on:
            <p className="mt-1 font-semibold">{steps}</p>
          </div>
        ) : null}
        <div className="grid gap-1">
          {!showSteps && (
            <Button className="h-10 rounded-full bg-gradient-to-r from-orange-500 to-rose-500 text-[15px] font-bold text-white hover:opacity-95" onClick={turnOn}>
              Turn on notifications
            </Button>
          )}
          {/* No "later" button: the × at the top right closes it. */}
          {showSteps && (
            <Button variant="ghost" className="h-9 rounded-full text-[13px] font-semibold text-slate-500 hover:bg-transparent hover:text-slate-700" onClick={close}>OK</Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
