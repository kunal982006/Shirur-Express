// When a restaurant / stall page is opened from a share link (?item=<dish id>), the shared dish
// pops up from the bottom: big photo, name, price, description and an Add button. Closing it
// leaves the customer on the full menu.
import { useEffect, useState } from "react";
import { Minus, Plus } from "lucide-react";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";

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

export function SharedDishSheet({ dish, open, onOpenChange, shopName, quantity, onAdd, onRemove, closed, badge, orderCount }: SharedDishSheetProps) {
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
          ) : quantity === 0 ? (
            <Button className="h-12 w-full rounded-xl bg-green-600 text-base font-extrabold hover:bg-green-700" onClick={onAdd}>
              Add to cart · ₹{Number(dish.price)}
            </Button>
          ) : (
            <div className="flex items-center gap-3">
              <div className="flex h-12 flex-1 items-center justify-between rounded-xl border-2 border-green-600 px-2">
                <Button variant="ghost" size="icon" onClick={onRemove} aria-label="Remove one"><Minus className="h-5 w-5" /></Button>
                <span className="text-lg font-extrabold text-green-700">{quantity}</span>
                <Button variant="ghost" size="icon" onClick={onAdd} aria-label="Add one"><Plus className="h-5 w-5 text-green-700" /></Button>
              </div>
              <Button className="h-12 flex-1 rounded-xl" onClick={() => onOpenChange(false)}>See full menu</Button>
            </div>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
