// Asks Android app users on an old Play Store version to update.
// Apps before versionCode 14 have no getAppVersionCode(), so they count as version 0.
// The versions to compare against come from Render env vars via /api/app-version.

import { useEffect, useState, type MouseEvent } from "react";
import { API_BASE_URL } from "@/lib/api";
import { Download } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

const PLAY_STORE_URL = "https://play.google.com/store/apps/details?id=com.shirurexpress.app";
const SNOOZE_KEY = "appUpdateSnoozedUntil";
const SNOOZE_MS = 24 * 60 * 60 * 1000;
// Change this to show the popup once more to everyone on an old version, even if they chose "Later".
const CAMPAIGN = "2026-12-15";
const CAMPAIGN_KEY = "appUpdateCampaignShown";

function installedVersionCode(): number | null {
  const bridge = (window as any).AndroidApp;
  if (!bridge) return null; // browser, not the app
  try {
    return typeof bridge.getAppVersionCode === "function" ? Number(bridge.getAppVersionCode()) || 0 : 0;
  } catch {
    return 0;
  }
}

export default function AppUpdatePopup() {
  const [open, setOpen] = useState(false);
  const [forced, setForced] = useState(false);

  useEffect(() => {
    const installed = installedVersionCode();
    if (installed === null) return;

    fetch(`${API_BASE_URL}/api/app-version`)
      .then((r) => r.json())
      .then(({ latestVersionCode, minVersionCode }: { latestVersionCode: number; minVersionCode: number }) => {
        const mustUpdate = installed < minVersionCode;
        if (!mustUpdate && installed >= latestVersionCode) return;
        if (!mustUpdate) {
          let snoozedUntil = 0;
          let campaignShown = true;
          try {
            snoozedUntil = Number(localStorage.getItem(SNOOZE_KEY)) || 0;
            campaignShown = localStorage.getItem(CAMPAIGN_KEY) === CAMPAIGN;
            localStorage.setItem(CAMPAIGN_KEY, CAMPAIGN);
          } catch {}
          if (campaignShown && Date.now() < snoozedUntil) return;
        }
        (window as any).__appUpdatePopupOpen = true;
        setForced(mustUpdate);
        setOpen(true);
      })
      .catch(() => {});
  }, []);

  const later = () => {
    try { localStorage.setItem(SNOOZE_KEY, String(Date.now() + SNOOZE_MS)); } catch {}
    (window as any).__appUpdatePopupOpen = false;
    setOpen(false);
  };

  // The app opens non-Shirur links outside the WebView, so this lands in the Play Store app.
  const update = (e: MouseEvent) => {
    if (forced) e.preventDefault(); // keep the popup up until they actually update
    window.location.href = PLAY_STORE_URL;
  };

  return (
    <AlertDialog open={open} onOpenChange={(o) => !o && !forced && later()}>
      {/* Own look: Shirur-blue header with the logo, white body. */}
      <AlertDialogContent onOpenAutoFocus={(e) => e.preventDefault()} className="w-[calc(100%-2.5rem)] max-w-[21rem] gap-0 overflow-hidden rounded-[28px] border-0 p-0 sm:rounded-[28px] data-[state=open]:!animate-[signup-pop_0.45s_cubic-bezier(0.34,1.56,0.64,1)]">
        <div className="relative bg-gradient-to-br from-[#0d4294] via-[#1257c4] to-[#2f7cf6] px-5 pb-5 pt-6 text-center text-white">
          <div className="pointer-events-none absolute -right-8 -top-10 h-32 w-32 rounded-full bg-white/10" />
          <div className="pointer-events-none absolute -bottom-12 -left-10 h-28 w-28 rounded-full bg-white/10" />
          <div className="relative mx-auto mb-3 h-16 w-16">
            <img src="/shirur-express-logo.png" alt="" className="h-16 w-16 rounded-2xl bg-white object-cover p-1 shadow-lg" />
            <span className="absolute -right-2 -top-2 rounded-full bg-emerald-400 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wide text-emerald-950 shadow">New</span>
          </div>
          <AlertDialogHeader className="space-y-1 text-center sm:text-center">
            <AlertDialogTitle className="text-lg font-extrabold text-white">A fresh update is here 🎉</AlertDialogTitle>
            <AlertDialogDescription className="text-[13px] text-white/85">
              Update Shirur Express on the Play Store to get the newest features.
            </AlertDialogDescription>
          </AlertDialogHeader>
        </div>
        <div className="space-y-3 bg-white px-5 pb-5 pt-4">
          <div className="flex justify-center gap-1.5 text-[11px] font-semibold text-slate-700">
            <span className="rounded-full bg-blue-50 px-2.5 py-1">⚡ Faster</span>
            <span className="rounded-full bg-blue-50 px-2.5 py-1">✨ Smoother</span>
            <span className="rounded-full bg-blue-50 px-2.5 py-1">🔔 Offers</span>
          </div>
          <AlertDialogFooter className="flex-col gap-1 sm:flex-col sm:space-x-0">
            <AlertDialogAction onClick={update} className="h-10 w-full rounded-full bg-[#0f4ea8] text-[15px] font-bold hover:bg-[#0d4294]">
              <Download className="mr-1.5 h-4 w-4" /> Update now
            </AlertDialogAction>
            {!forced && (
              <AlertDialogCancel onClick={later} className="mt-0 h-9 w-full rounded-full border-0 text-[13px] font-semibold text-slate-500 shadow-none hover:bg-slate-50 hover:text-slate-700 sm:mt-0">
                Later
              </AlertDialogCancel>
            )}
          </AlertDialogFooter>
          {/* An app installed from an APK file is signed with a different key than the Play Store
              version, so Android refuses to update it. Removing it first is the only way. */}
          <details className="text-center text-[12px] text-slate-600">
            <summary className="cursor-pointer list-none py-1 font-semibold text-[#0f4ea8] underline [&::-webkit-details-marker]:hidden">
              Play Store says "Can't install"?
            </summary>
            <ol className="mt-1 list-decimal space-y-1 rounded-xl bg-slate-50 py-2.5 pl-7 pr-3 text-left">
              <li>Uninstall Shirur Express from this phone.</li>
              <li>Open the Play Store, search "Shirur Express" and install it.</li>
              <li>Log in with the same account. Your past orders will still be there.</li>
            </ol>
          </details>
        </div>
      </AlertDialogContent>
    </AlertDialog>
  );
}
