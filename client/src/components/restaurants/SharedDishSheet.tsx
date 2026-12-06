// When a restaurant / stall page is opened from a share link (?item=<dish id>), the shared dish
// pops up from the bottom: big photo, name, price, description and an Add button. Closing it
// leaves the customer on the full menu.
import { useEffect, useState } from "react";
import { Minus, Plus } from "lucide-react";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { useLocation } from "wouter";

const FALLBACK = "https://images.unsplash.com/photo-1546833999-b9f581a1996d?w=800&auto=format&fit=crop&q=60";

/** The dish named by ?item= once the menu has loaded, and whether its popup is open. */
export function useSharedDish<T extends { id: string }>(menu: T[] | undefined) {
  const [sharedId] = useState(() =>
    typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("item"));
  const [open, setOpen] = useState(false);
  const [shown, setShown] = useState(false);
  const dish = sharedId ? menu?.find((item) => item.id === sharedId) : undefined;
  useEffect(() => {
    if (dish && !shown) {
      setShown(true);
      setOpen(true);
    }
  }, [dish, shown]);
  return { dish, open, setOpen };
}

interface SharedDishSheetProps {
  dish: { id: string; name: string; price: string | number; description?: string | null; imageUrl?: string | null; isVeg?: boolean | null } | undefined;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  shopName?: string;
  quantity: number;
  onAdd: () => void;
  onRemove: () => void;
  closed?: boolean;
  badge?: string | null;
  orderCount?: string | null;
}

export function SharedDishSheet({ dish, open, onOpenChange, shopName, quantity, onAdd, closed, badge, orderCount }: SharedDishSheetProps) {
  // How many to add (starts at 1), and how many were just added.
  const [count, setCount] = useState(1);
  const [added, setAdded] = useState(0);
  const [, navigate] = useLocation();
  if (!dish) return null;
  const isVeg = dish.isVeg !== false;
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className="max-h-[88vh] overflow-y-auto rounded-t-3xl p-0 [&>button]:z-10 [&>button]:rounded-full [&>button]:bg-white/90 [&>button]:p-1.5 [&>button]:opacity-100 [&>button]:shadow">
        <img
          src={dish.imageUrl || FALLBACK}
          alt={dish.name}
          className="h-64 w-full rounded-t-3xl object-cover sm:h-80"
          onError={(e) => { e.currentTarget.src = FALLBACK; }}
        />
        <div className="space-y-3 p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          <div className="flex items-start gap-2">
            <span className={`mt-1.5 flex h-4 w-4 shrink-0 items-center justify-center border-2 ${isVeg ? "border-green-600" : "border-red-600"}`}>
              <span className={`h-2 w-2 rounded-full ${isVeg ? "bg-green-600" : "bg-red-600"}`} />
            </span>
            <div className="min-w-0">
              <SheetTitle className="text-xl font-extrabold leading-tight">{dish.name}</SheetTitle>
              {shopName && <p className="text-sm text-muted-foreground">{shopName}</p>}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-2xl font-extrabold">₹{Number(dish.price)}</span>
            {badge && <span className="rounded-md bg-orange-100 px-2 py-0.5 text-xs font-bold text-orange-700">{badge}</span>}
          </div>
          {orderCount && <p className="text-sm font-semibold text-orange-600">🔥 {orderCount}</p>}
          <SheetDescription className="text-sm leading-relaxed text-slate-600">
            {dish.description || "Freshly prepared and delivered hot from " + (shopName || "the restaurant") + "."}
          </SheetDescription>

          {closed ? (
            <div className="rounded-xl bg-red-50 p-3 text-center text-sm font-semibold text-red-600">This restaurant is closed right now</div>
          ) : added > 0 ? (
            <div className="space-y-2 pt-1">
              <div className="rounded-xl bg-green-50 px-3 py-2.5 text-center text-sm font-bold text-green-700">
                ✓ {added} added · {quantity} in your cart
              </div>
              <Button className="h-12 w-full rounded-xl bg-green-600 text-base font-extrabold hover:bg-green-700" onClick={() => navigate("/checkout")}>
                View cart →
              </Button>
              <div className="flex justify-between text-sm font-semibold">
                <button type="button" className="text-primary" onClick={() => setAdded(0)}>+ Add more</button>
                <button type="button" className="text-primary" onClick={() => onOpenChange(false)}>See full menu</button>
              </div>
            </div>
          ) : (
            <div className="space-y-3 pt-1">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-slate-700">Quantity</span>
                <div className="flex h-11 items-center rounded-xl border-2 border-green-600">
                  <Button variant="ghost" size="icon" className="h-full w-11" disabled={count <= 1} onClick={() => setCount((c) => Math.max(1, c - 1))} aria-label="One less">
                    <Minus className="h-5 w-5" />
                  </Button>
                  <span className="w-10 text-center text-lg font-extrabold text-green-700">{count}</span>
                  <Button variant="ghost" size="icon" className="h-full w-11" disabled={count >= 50} onClick={() => setCount((c) => Math.min(50, c + 1))} aria-label="One more">
                    <Plus className="h-5 w-5 text-green-700" />
                  </Button>
                </div>
              </div>
              <Button
                className="h-12 w-full rounded-xl bg-green-600 text-base font-extrabold hover:bg-green-700"
                onClick={() => {
                  for (let i = 0; i < count; i++) onAdd();
                  setAdded(count);
                  setCount(1);
                }}
              >
                Add {count} to cart · ₹{count * Number(dish.price)}
              </Button>
              {quantity > 0 && (
                <p className="text-center text-xs font-semibold text-green-700">Already {quantity} in your cart</p>
              )}
            </div>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
