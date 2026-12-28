// "G-Mart Best Sellers" on the home page: a sideways row of small product cards with an
// ADD button. Hidden while G-Mart is closed; items out of stock drop out by themselves.
import { useRef, useState } from "react";
import { useLocation } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { ChevronRight, Minus, Plus } from "lucide-react";
import api from "@/lib/api";
import { useCartStore } from "@/hooks/use-cart-store";
import { BEST_SELLER_GROUPS, GMART_BEST_SELLERS, type BestSeller, type BestSellerGroup } from "@shared/gmart-best-sellers";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";

type LiveProduct = { id: string; name: string; price: string; imageUrl: string | null; providerId: string };
type Row = { card: BestSeller; product: LiveProduct };

function BestSellerCard({ row, onAdd }: { row: Row; onAdd: () => void }) {
  const { card, product } = row;
  const quantity = useCartStore((s) => s.items.find((i) => i.id === product.id)?.quantity ?? 0);
  const updateQuantity = useCartStore((s) => s.updateQuantity);
  return (
    <article className="flex w-[29.5vw] max-w-[136px] shrink-0 snap-start flex-col rounded-xl border border-slate-200 bg-white p-1.5 shadow-sm" data-testid={`best-seller-${product.id}`}>
      <div className="grid aspect-square w-full place-items-center overflow-hidden rounded-lg bg-white">
        <img src={product.imageUrl || ""} alt={card.name} loading="lazy" decoding="async" className="h-full w-full object-contain" />
      </div>
      <p className="mt-1.5 line-clamp-2 min-h-[2.5em] text-[11.5px] font-bold leading-tight text-slate-900">{card.name}</p>
      <p className="mt-0.5 text-[10px] font-medium text-slate-500">{card.size}</p>
      <p className="mt-1 text-[13px] font-extrabold leading-none text-slate-900">₹{Number(product.price)}</p>
      {quantity === 0 ? (
        <button
          className="mt-1.5 h-8 w-full rounded-lg border border-[#0C831F] bg-[#F1FBF3] text-xs font-extrabold text-[#0C831F] active:scale-95"
          aria-label={`Add ${card.name}`}
          onClick={onAdd}
        >
          ADD
        </button>
      ) : (
        <div className="mt-1.5 flex h-8 w-full items-center justify-between rounded-lg bg-[#0C831F] text-white">
          <button className="grid h-8 w-8 place-items-center" aria-label={`Remove one ${card.name}`} onClick={() => updateQuantity(product.id, -1)}><Minus className="h-3.5 w-3.5" /></button>
          <span className="text-xs font-extrabold" aria-live="polite">{quantity}</span>
          <button className="grid h-8 w-8 place-items-center" aria-label={`Add one more ${card.name}`} onClick={() => updateQuantity(product.id, 1)}><Plus className="h-3.5 w-3.5" /></button>
        </div>
      )}
    </article>
  );
}

export function GmartBestSellers() {
  const [, navigate] = useLocation();
  const [group, setGroup] = useState<BestSellerGroup | "all">("all");
  const [replaceWith, setReplaceWith] = useState<LiveProduct | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const addItem = useCartStore((s) => s.addItem);
  const clearCart = useCartStore((s) => s.clearCart);

  const { data } = useQuery<LiveProduct[]>({
    queryKey: ["/api/grocery-best-sellers"],
    queryFn: () => api.get("/grocery-best-sellers").then((r) => r.data),
    staleTime: 60 * 1000,
  });

  const live = new Map((Array.isArray(data) ? data : []).map((p) => [p.id, p]));
  const rows: Row[] = GMART_BEST_SELLERS.flatMap((card) => {
    const product = live.get(card.id);
    return product ? [{ card, product: card.imageUrl ? { ...product, imageUrl: card.imageUrl } : product }] : [];
  });
  if (rows.length < 3) return null; // closed, or almost everything is out of stock

  const groups = BEST_SELLER_GROUPS.filter((g) => rows.some((r) => r.card.group === g.id));
  const active = group === "all" || groups.some((g) => g.id === group) ? group : "all";
  const shown = active === "all" ? rows : rows.filter((r) => r.card.group === active);

  const put = (p: LiveProduct) =>
    addItem({ id: p.id, name: p.name, price: Number(p.price), imageUrl: p.imageUrl || undefined, providerId: p.providerId, itemType: "grocery" });
  const add = (p: LiveProduct) => {
    // One order is from one shop: ask before a food cart is replaced.
    const inCart = useCartStore.getState().items[0];
    if (inCart?.providerId && inCart.providerId !== p.providerId) setReplaceWith(p);
    else put(p);
  };
  const pick = (id: BestSellerGroup | "all") => {
    setGroup(id);
    listRef.current?.scrollTo({ left: 0 });
  };

  return (
    <section aria-labelledby="gmart-best-sellers" className="-mx-3 bg-gradient-to-b from-[#E9F8EC] to-[#F6FCF7] px-3 py-3 sm:mx-0 sm:rounded-2xl">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id="gmart-best-sellers" className="text-base font-extrabold leading-tight tracking-tight text-slate-950">G-Mart Best Sellers</h2>
          <p className="mt-0.5 text-[11px] text-slate-600">Snacks, cold drinks and daily groceries in 10 minutes</p>
        </div>
        <button className="inline-flex shrink-0 items-center py-0.5 text-xs font-bold text-[#0C831F]" onClick={() => navigate("/grocery")}>
          See all <ChevronRight className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="-mx-3 mt-2 flex gap-1.5 overflow-x-auto px-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {[{ id: "all" as const, label: "All" }, ...groups].map((g) => (
          <button
            key={g.id}
            aria-pressed={active === g.id}
            onClick={() => pick(g.id)}
            className={`h-8 shrink-0 rounded-full border px-3 text-[11.5px] font-bold ${active === g.id ? "border-[#0C831F] bg-[#0C831F] text-white" : "border-slate-200 bg-white text-slate-700"}`}
          >
            {g.label}
          </button>
        ))}
      </div>

      <div ref={listRef} className="-mx-3 mt-2.5 flex snap-x scroll-pl-3 gap-2 overflow-x-auto px-3 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {shown.map((row) => <BestSellerCard key={row.card.id} row={row} onAdd={() => add(row.product)} />)}
      </div>

      <AlertDialog open={!!replaceWith} onOpenChange={(open) => { if (!open) setReplaceWith(null); }}>
        <AlertDialogContent className="max-w-sm rounded-2xl">
          <AlertDialogHeader>
            <AlertDialogTitle>Replace cart items?</AlertDialogTitle>
            <AlertDialogDescription>Your cart has items from another shop. One order can be from one shop only. Clear the cart and add this G-Mart item?</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep my cart</AlertDialogCancel>
            <AlertDialogAction onClick={() => { if (replaceWith) { clearCart(); put(replaceWith); } setReplaceWith(null); }}>Replace</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
