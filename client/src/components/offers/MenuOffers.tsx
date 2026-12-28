// Combo offers shown as ads inside a restaurant's menu: a card among the dishes, and a small
// bar that slides up from the bottom once the customer has scrolled down the menu. Only
// offers live today, from open restaurants; this restaurant's own offer comes first. Each
// opens the offer popup (add to cart, share).

import { useEffect, useState } from "react";
import { useQueries } from "@tanstack/react-query";
import { X } from "lucide-react";
import { apiRequest } from "@/lib/queryClient";
import { useCartStore } from "@/hooks/use-cart-store";
import { ComboOfferDialog } from "@/components/offers/ComboOfferDialog";
import { bannerOffers, istDate, offerDatesLabel, type ComboOffer } from "@shared/offers";
import type { ServiceProvider } from "@shared/schema";

/** Live offers for this menu: this restaurant's first, then dated ones; closed restaurants left out. */
export function useMenuOffers(providerId: string | undefined): ComboOffer[] {
  const live = bannerOffers();
  const shopIds = Array.from(new Set(live.map((o) => o.providerId)));
  const shops = useQueries({
    queries: shopIds.map((id) => ({
      queryKey: ["restaurant", id],
      queryFn: () => apiRequest("GET", `/api/service-providers/${id}`).then((r) => r.json() as Promise<ServiceProvider>),
      staleTime: 5 * 60 * 1000,
    })),
  });
  const closed = new Set(shops.map((q, i) => (q.data?.isAvailable === false ? shopIds[i] : null)).filter(Boolean));
  return live
    .filter((o) => !closed.has(o.providerId))
    // This restaurant's own offers first, then offers that end soon (dated), then the rest.
    .sort((a, b) =>
      Number(b.providerId === providerId) - Number(a.providerId === providerId) ||
      Number(!!b.validUntil) - Number(!!a.validUntil));
}

/** Asks before an offer from another restaurant replaces what's in the cart. */
function useOpenOffer() {
  const { items } = useCartStore();
  const [offer, setOffer] = useState<ComboOffer | null>(null);
  const open = (o: ComboOffer) => setOffer(o);
  const confirmAdd = (o: ComboOffer) => {
    const other = items.length > 0 && items[0].providerId && items[0].providerId !== o.providerId;
    return !other || window.confirm(`तुमच्या cart मधले पदार्थ काढून ${o.shopName} ची ही offer टाकायची का?\n(एका वेळी एकाच restaurant मधून order करता येते.)`);
  };
  const dialog = offer ? (
    <ComboOfferDialog offer={offer} open={!!offer} onOpenChange={(v) => !v && setOffer(null)} confirmAdd={confirmAdd} />
  ) : null;
  return { open, dialog };
}

const savings = (o: ComboOffer) => {
  const regular = o.items.reduce((sum, i) => sum + (i.regularPrice || 0) * i.quantity, 0);
  return regular > o.price ? regular : null;
};

export function MenuOfferCard({ offer, ownShop }: { offer: ComboOffer; ownShop: boolean }) {
  const { open, dialog } = useOpenOffer();
  const regular = savings(offer);
  const dates = offerDatesLabel(offer);
  return (
    <>
      {dialog}
      <div
        role="button"
        tabIndex={0}
        onClick={() => open(offer)}
        onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && open(offer)}
        className="relative mx-3 my-3 flex cursor-pointer gap-3 overflow-hidden rounded-2xl border-[1.5px] border-amber-200 bg-card p-3 shadow-[0_6px_20px_rgba(234,88,12,0.15)] dark:border-amber-900/60"
        aria-label={`Offer: ${offer.title} from ${offer.shopName} for ₹${offer.price}`}
      >
        <span className="absolute -left-8 top-2.5 -rotate-[40deg] bg-red-600 px-9 py-0.5 text-[9px] font-black tracking-widest text-white shadow">OFFER</span>
        <img src={offer.image} alt="" loading="lazy" className="h-28 w-28 shrink-0 rounded-xl object-cover" />
        <div className="min-w-0">
          <p className="text-[10px] font-extrabold uppercase tracking-wide text-amber-700 dark:text-amber-400">
            {dates ? `🎄 ${dates}` : "🔥 Combo"} · {ownShop ? "इथेच मिळेल" : offer.shopName}
          </p>
          <p className="mt-0.5 text-[15px] font-black leading-tight">{offer.title}</p>
          <p className="mt-0.5 text-xs text-muted-foreground">{offer.items.map((i) => i.name).join(" + ")}</p>
          <div className="mt-1.5 flex flex-wrap items-baseline gap-1.5">
            <span className="text-xl font-black text-green-700 dark:text-green-400">₹{offer.price}</span>
            {regular && (
              <>
                <s className="text-xs text-muted-foreground">₹{regular}</s>
                <span className="rounded-md bg-green-100 px-1.5 py-0.5 text-[10px] font-extrabold text-green-700 dark:bg-green-950 dark:text-green-400">Save ₹{regular - offer.price}</span>
              </>
            )}
          </div>
          <span className="mt-1.5 inline-block rounded-lg bg-green-600 px-3.5 py-1.5 text-xs font-extrabold text-white">+ Add combo</span>
        </div>
      </div>
    </>
  );
}

const peekClosedKey = () => `menu-offer-peek-closed:${istDate()}`;

/** Slides up after the customer has scrolled well into the menu. Closed = hidden for today. */
export function MenuOfferPeek({ offer }: { offer: ComboOffer }) {
  const { open, dialog } = useOpenOffer();
  const [shown, setShown] = useState(false);
  const [closed, setClosed] = useState(() => {
    try { return localStorage.getItem(peekClosedKey()) === "1"; } catch { return false; }
  });
  useEffect(() => {
    if (closed) return;
    const onScroll = () => setShown(window.scrollY > 1400);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [closed]);
  if (closed) return dialog;
  const dates = offerDatesLabel(offer);
  const close = (e: React.MouseEvent) => {
    e.stopPropagation();
    setClosed(true);
    try { localStorage.setItem(peekClosedKey(), "1"); } catch { /* private mode */ }
  };
  return (
    <>
      {dialog}
      <div
        className={`fixed inset-x-2.5 bottom-[calc(5.25rem+env(safe-area-inset-bottom))] z-40 transition-all duration-300 md:left-auto md:right-6 md:w-96 ${shown ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-6 opacity-0"}`}
      >
        <div
          role="button"
          tabIndex={0}
          onClick={() => open(offer)}
          onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && open(offer)}
          className="relative flex cursor-pointer items-center gap-2.5 rounded-2xl bg-gradient-to-br from-emerald-900 to-emerald-600 px-2.5 py-2 text-white shadow-[0_14px_30px_rgba(0,0,0,0.35)]"
          aria-label={`Offer: ${offer.title} for ₹${offer.price}`}
        >
          <img src={offer.image} alt="" className="h-[52px] w-[52px] shrink-0 rounded-xl border-2 border-white object-cover" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13px] font-black">{offer.title} फक्त ₹{offer.price}</p>
            <p className="truncate text-[11px] text-emerald-100">{dates ? `🎄 ${dates} · ` : ""}{offer.shopName}</p>
          </div>
          <span className="shrink-0 rounded-lg bg-yellow-300 px-3 py-1.5 text-xs font-extrabold text-emerald-950">Add</span>
          <button
            type="button"
            onClick={close}
            aria-label="Close offer"
            className="absolute -right-1.5 -top-2 flex h-6 w-6 items-center justify-center rounded-full border-2 border-white bg-slate-900 text-white"
          >
            <X className="h-3 w-3" />
          </button>
        </div>
      </div>
    </>
  );
}
