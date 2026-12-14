import { useMemo } from "react";
import { Link } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { ChevronRight, Plus } from "lucide-react";
import { apiRequest } from "@/lib/queryClient";
import { useCartStore } from "@/hooks/use-cart-store";
import { SMALL_ORDER_FREE_FROM, smallOrderFeeFor } from "@shared/coupons";
import { isAddOnCategory } from "@shared/add-ons";
import { sideKindOf, sideKindsFor } from "@shared/upsell-filter";

type CartLine = { id: string; itemType?: string; providerId?: string };
type MenuDish = { id: string; name: string; price: string | number; imageUrl?: string | null; category?: string | null; isVeg?: boolean | null; isAvailable?: boolean | null };

const SUGGESTION_COUNT = 4;

/**
 * Checkout only: "Add ₹108 more & save ₹10", a row of dishes from the same shop
 * (one tap adds them, and every one lowers the fee), and "View menu" back to the shop.
 * Renders nothing once the cart is big enough.
 */
export function SmallOrderFeeNudge({ subtotal, items, className = "" }: { subtotal: number; items: CartLine[]; className?: string }) {
  const { addItem } = useCartStore();
  const shop = items.find((item) => item.providerId) ?? items[0];
  const shopId = shop?.providerId;
  const shopType = shop?.itemType === "restaurant" || shop?.itemType === "street_food" ? shop.itemType : null;
  const fee = smallOrderFeeFor(subtotal);

  const { data: menu } = useQuery<MenuDish[]>({
    queryKey: ["small-order-suggestions", shopType, shopId],
    queryFn: () =>
      apiRequest("GET", shopType === "restaurant" ? `/api/restaurant-menu-items?providerId=${shopId}` : `/api/street-food-items?providerId=${shopId}`)
        .then((res) => res.json()),
    enabled: fee > 0 && !!shopId && !!shopType,
    staleTime: 5 * 60 * 1000,
  });

  const addMore = Math.max(0, Math.ceil(SMALL_ORDER_FREE_FROM - subtotal));

  const suggestions = useMemo(() => {
    if (!Array.isArray(menu) || addMore <= 0) return [];
    const inCart = new Set(items.map((item) => item.id));
    const dishes = menu
      .map((dish) => ({ ...dish, priceNum: Number(dish.price), side: sideKindOf(dish) }))
      .filter((dish) => dish.isAvailable !== false && dish.priceNum > 0 && !inCart.has(dish.id));
    // Extras and sides only next to a dish they go with (extra pav with pav bhaji, cheese with pizza…).
    const cartDishes = menu.filter((dish) => inCart.has(dish.id));
    const wanted = sideKindsFor(cartDishes);
    // Extras from the same menu section first (Extra Cheese under Pizza for a pizza).
    const cartCategories = new Set(cartDishes.map((dish) => dish.category));
    const pairs = dishes.filter((dish) => dish.side && dish.side !== "other" && wanted.has(dish.side))
      .sort((a, b) => Number(cartCategories.has(b.category)) - Number(cartCategories.has(a.category)) || a.priceNum - b.priceNum)
      .slice(0, 2);
    const mains = dishes.filter((dish) => dish.side === null);
    // Every rupee added lowers the fee, so suggest proper dishes (₹40+, or the whole gap if less), cheapest first.
    const floor = Math.min(40, addMore);
    const picks = mains.filter((dish) => dish.priceNum >= floor).sort((a, b) => a.priceNum - b.priceNum);
    return [...pairs, ...picks].slice(0, SUGGESTION_COUNT);
  }, [menu, items, addMore]);

  if (fee <= 0 || subtotal <= 0) return null;
  const menuPath = menuPathForCart(items);

  return (
    <div className={`rounded-xl bg-amber-50 px-3 py-2.5 short:py-2 dark:bg-amber-950/40 ${className}`} data-testid="small-order-fee-nudge">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-semibold text-amber-900 dark:text-amber-200">Add ₹{addMore} more & save ₹{fee}</span>
        <Link href={menuPath} className="flex shrink-0 items-center text-sm font-bold text-amber-900 underline-offset-2 hover:underline dark:text-amber-200" data-testid="link-view-menu">
          View menu <ChevronRight className="h-4 w-4" />
        </Link>
      </div>
      {suggestions.length > 0 && (
        <div className="-mx-1 mt-2 flex gap-2 overflow-x-auto px-1 [scrollbar-width:none]">
          {suggestions.map((dish) => (
            <div key={dish.id} className="w-[104px] shrink-0 overflow-hidden rounded-lg border border-amber-200 bg-white dark:border-amber-900 dark:bg-slate-900" data-testid={`suggestion-${dish.id}`}>
              {dish.imageUrl ? (
                <img src={dish.imageUrl} alt="" loading="lazy" className="h-14 w-full object-cover short:h-10 xshort:hidden" />
              ) : (
                <div className="flex h-14 w-full items-center justify-center bg-amber-100 text-2xl short:h-10 xshort:hidden dark:bg-amber-900/40">🍽️</div>
              )}
              <div className="px-2 pb-2 pt-1.5">
                <p className="truncate text-xs font-semibold leading-4">{dish.name}</p>
                <div className="mt-1 flex items-center justify-between">
                  <span className="text-xs font-bold">₹{dish.priceNum}</span>
                  <button
                    type="button"
                    onClick={() => addItem({
                      addOn: shopType === "street_food" && isAddOnCategory(dish.category) ? true : undefined,
                      id: dish.id, name: dish.name, price: dish.priceNum, imageUrl: dish.imageUrl || undefined,
                      providerId: shopId, itemType: shopType!,
                    })}
                    className="flex h-6 items-center gap-0.5 rounded-md border border-green-600 px-1.5 text-[11px] font-extrabold text-green-700 active:scale-95 dark:text-green-400"
                    data-testid={`button-add-suggestion-${dish.id}`}
                  >
                    <Plus className="h-3 w-3" /> ADD
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** Menu page of the shop the cart is from, for "View menu". */
export function menuPathForCart(items: { itemType?: string; providerId?: string }[]): string {
  const first = items.find((item) => item.providerId) ?? items[0];
  const id = first?.providerId;
  switch (first?.itemType) {
    case "restaurant": return id ? `/restaurants/${id}` : "/restaurants";
    case "street_food": return id ? `/street-food/${id}` : "/";
    case "cake": return id ? `/cake-shop-menu/${id}` : "/cake-shop";
    case "grocery": return "/grocery";
    default: return "/";
  }
}

export default SmallOrderFeeNudge;
