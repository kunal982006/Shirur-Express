// Entry button for the G-Mart AI shopkeeper, under the G-Mart search bar. Shown only when the
// server says the feature is on and G-Mart is open (same rule as the rest of the page).
import { lazy, Suspense, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Mic } from "lucide-react";
import { fetchShopkeeperStatus } from "./api";

const ShopkeeperSheet = lazy(() => import("./ShopkeeperSheet"));

export default function ShopkeeperButton({ providerId, closed }: { providerId?: string; closed: boolean }) {
  const [open, setOpen] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const { data: status } = useQuery({
    queryKey: ["/api/gmart-ai/status"],
    queryFn: fetchShopkeeperStatus,
    staleTime: 5 * 60 * 1000,
  });

  if (!status?.enabled || !providerId || closed) return null;

  return (
    <>
      <button
        onClick={() => {
          setLoaded(true);
          setOpen(true);
        }}
        className="mt-2.5 w-full flex items-center gap-3 rounded-2xl bg-[#0C831F] px-4 py-3 text-left text-white shadow-md active:scale-[0.99] transition-transform"
        data-testid="gmart-ai-open"
      >
        <span className="h-11 w-11 flex-shrink-0 rounded-full bg-white/15 flex items-center justify-center">
          <Mic className="h-5 w-5" />
        </span>
        <span className="min-w-0">
          <span className="block text-[16px] font-extrabold leading-tight">Say what you want · बोलून सांगा</span>
          <span className="block mt-0.5 text-[12.5px] leading-snug text-white/90">Or send a photo of your list · यादीचा फोटो</span>
        </span>
      </button>
      {loaded && (
        <Suspense fallback={null}>
          <ShopkeeperSheet open={open} onOpenChange={setOpen} status={status} />
        </Suspense>
      )}
    </>
  );
}
