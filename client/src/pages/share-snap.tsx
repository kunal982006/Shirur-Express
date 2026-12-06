// "Share Snap": the customer's premium snap for a delivered order, shared once to Snapchat.
// Opened from the "Your order has been delivered" notification or from the order tracking page.
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocation, useRoute } from "wouter";
import { CheckCircle2, Loader2 } from "lucide-react";
import api from "@/lib/api";
import { Button } from "@/components/ui/button";
import { drawSnapCard } from "@/lib/snap-card";
import { SHARE_SNAP_ENABLED } from "@shared/feature-flags";

type SnapInfo = { orderId: string; name: string; deliveredAt: string | null; shared: boolean };

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(",")[1] || "");
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

/**
 * Hands the image to Snapchat. Resolves to "shared", "cancelled" or "unsupported".
 * Android app (1.5.4+): straight into Snapchat. Phones' browsers and iPhone: the system share sheet.
 */
async function shareToSnapchat(blob: Blob): Promise<"shared" | "cancelled" | "unsupported"> {
  const android = (window as any).AndroidApp;
  if (android && typeof android.shareImageToSnapchat === "function") {
    return android.shareImageToSnapchat(await blobToBase64(blob)) ? "shared" : "unsupported";
  }
  const file = new File([blob], "shirur-express-snap.jpg", { type: "image/jpeg" });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return "shared";
    } catch (err: any) {
      return err?.name === "AbortError" ? "cancelled" : "unsupported";
    }
  }
  return "unsupported";
}

function ShareSnapPage() {
  const [, params] = useRoute("/share-snap/:orderId");
  const [, setLocation] = useLocation();
  const queryClient = useQueryClient();
  const orderId = params?.orderId;
  const [blob, setBlob] = useState<Blob | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  const { data, isLoading, error } = useQuery<SnapInfo>({
    queryKey: ["snapShare", orderId],
    queryFn: async () => (await api.get(`/snap-share/${orderId}`)).data,
    enabled: !!orderId,
    retry: false,
  });

  // Draw the snap once the order is known (fonts first, so the sticker uses the app's font).
  useEffect(() => {
    if (!data || data.shared) return;
    let url: string | null = null;
    let cancelled = false;
    (async () => {
      await (document as any).fonts?.ready?.catch?.(() => {});
      const at = data.deliveredAt ? new Date(data.deliveredAt) : new Date();
      const b = await drawSnapCard({ name: data.name, at });
      if (cancelled) return;
      url = URL.createObjectURL(b);
      setBlob(b);
      setPreview(url);
    })().catch(() => setNote("Couldn't prepare your snap. Please try again."));
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [data]);

  const onShare = async () => {
    if (!blob || !orderId) return;
    setBusy(true);
    setNote(null);
    try {
      const result = await shareToSnapchat(blob);
      if (result === "shared") {
        await api.post(`/snap-share/${orderId}`).catch(() => {});
        queryClient.setQueryData(["snapShare", orderId], { ...data, shared: true });
      } else if (result === "unsupported") {
        setNote("Sharing to Snapchat works in the Shirur Express app on your phone. If it doesn't open, please update the app.");
      }
    } finally {
      setBusy(false);
    }
  };

  const back = () => setLocation(orderId ? `/order/${orderId}/track` : "/");

  return (
    <div className="min-h-screen bg-neutral-950 text-white flex flex-col">
      <p className="font-semibold text-center pt-4 pb-3">Share your snap</p>
      <div className="flex-1 flex flex-col items-center px-6 pb-28">
        {isLoading ? (
          <Loader2 className="h-8 w-8 animate-spin mt-24 text-white/60" />
        ) : error || !data ? (
          <div className="text-center mt-24 space-y-3">
            <p className="font-semibold">Your snap appears once your order is delivered</p>
            <Button variant="secondary" onClick={back}>Back to my order</Button>
          </div>
        ) : data.shared ? (
          <div className="text-center mt-24 space-y-3">
            <CheckCircle2 className="h-12 w-12 text-emerald-400 mx-auto" />
            <p className="text-lg font-semibold">Snap shared ✨</p>
            <p className="text-sm text-white/60">Each order's snap can be shared once.</p>
            <Button variant="secondary" onClick={() => setLocation("/")}>Explore Shirur Express</Button>
          </div>
        ) : (
          <>
            <div className="w-full max-w-[250px] aspect-[9/16] rounded-3xl overflow-hidden bg-white/5 shadow-2xl mt-2">
              {preview ? (
                <img src={preview} alt="Your Shirur Express snap" className="w-full h-full object-cover" />
              ) : (
                <div className="w-full h-full flex items-center justify-center">
                  <Loader2 className="h-6 w-6 animate-spin text-white/50" />
                </div>
              )}
            </div>
            <p className="text-sm text-white/60 mt-4 text-center">
              Made just for you. Add your location, music or anything you like in Snapchat.
            </p>
            <Button
              onClick={onShare}
              disabled={!blob || busy}
              className="mt-5 w-full max-w-[300px] h-12 rounded-full bg-[#FFFC00] text-black hover:bg-[#f2ef00] font-semibold"
            >
              {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : "Share Snap 👻"}
            </Button>
            <p className="text-xs text-white/40 mt-2">You can share this snap once.</p>
            {note && <p className="text-sm text-amber-300 mt-3 text-center max-w-[300px]">{note}</p>}
          </>
        )}
      </div>
    </div>
  );
}

// Paused (shared/feature-flags.ts): links from older notifications go to the home screen.
export default function ShareSnap() {
  const [, setLocation] = useLocation();
  useEffect(() => {
    if (!SHARE_SNAP_ENABLED) setLocation("/");
  }, [setLocation]);
  return SHARE_SNAP_ENABLED ? <ShareSnapPage /> : null;
}
