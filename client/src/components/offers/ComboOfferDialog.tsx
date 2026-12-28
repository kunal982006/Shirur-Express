// Popup for a combo offer banner: the offer picture, what's in the combo with quantities
// and price, "Add to cart", and sharing (share sheet or straight to an Instagram story).

import { useState } from "react";
import { useLocation } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { Instagram, Loader2, Share2, ShoppingCart } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { apiRequest } from "@/lib/queryClient";
import { useCartStore } from "@/hooks/use-cart-store";
import { useToast } from "@/hooks/use-toast";
import { shareOffer, shareOfferToInstagramStory, type OfferShareResult } from "@/lib/share-offer";
import { offerDatesLabel, offerPhase, type ComboOffer } from "@shared/offers";
import type { RestaurantMenuItem, ServiceProvider } from "@shared/schema";

export function ComboOfferDialog({ offer, open, onOpenChange, confirmAdd }: {
  offer: ComboOffer;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Optional check before adding (e.g. asking before another restaurant's items are replaced). */
  confirmAdd?: (offer: ComboOffer) => boolean;
}) {
  const [, navigate] = useLocation();
  const { toast } = useToast();
  const { addItem, items } = useCartStore();
  const [sharing, setSharing] = useState<"share" | "story" | null>(null);

  const { data: shop } = useQuery<ServiceProvider>({
    queryKey: ["restaurant", offer.providerId],
    queryFn: () => apiRequest("GET", `/api/service-providers/${offer.providerId}`).then((r) => r.json()),
    enabled: open,
  });
  const { data: menu, isLoading } = useQuery<RestaurantMenuItem[]>({
    queryKey: ["restaurantMenu", offer.providerId],
    queryFn: () => apiRequest("GET", `/api/restaurant-menu-items?providerId=${offer.providerId}`).then((r) => r.json()),
    enabled: open,
  });
  const dish = menu?.find((m) => m.name.trim().toLowerCase() === offer.dishName.toLowerCase());
  const closed = shop?.isAvailable === false || dish?.isAvailable === false;
  const price = dish ? parseFloat(String(dish.price)) : offer.price;
  const regular = offer.items.reduce((sum, i) => sum + (i.regularPrice || 0) * i.quantity, 0);
  const inCart = !!dish && items.some((i) => i.id === dish.id);
  const phase = offerPhase(offer);
  const dates = offerDatesLabel(offer);

  const addToCart = () => {
    if (!dish) return;
    if (!inCart && confirmAdd && !confirmAdd(offer)) return;
    if (!inCart) {
      addItem({
        id: dish.id,
        name: dish.name,
        price,
        imageUrl: dish.imageUrl || undefined,
        providerId: offer.providerId,
        itemType: "restaurant",
      });
    }
    onOpenChange(false);
    navigate("/checkout");
  };

  const share = async (kind: "share" | "story") => {
    setSharing(kind);
    let result: OfferShareResult = "failed";
    try {
      result = kind === "share" ? await shareOffer(offer) : await shareOfferToInstagramStory(offer);
    } finally {
      setSharing(null);
    }
    if (result === "downloaded") {
      toast({
        title: "Picture saved",
        description: kind === "story" ? "Open Instagram → Your story, and pick this picture." : "The offer text is copied too. Paste it where you share the picture.",
      });
    } else if (result === "failed") {
      toast({ title: "Couldn't share right now", description: "Please try again.", variant: "destructive" });
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92dvh] w-[calc(100%-1.5rem)] max-w-md gap-0 overflow-y-auto rounded-2xl p-0">
        <img src={offer.image} alt={`${offer.title}: ${offer.items.map((i) => i.name).join(", ")}`} className="aspect-[4/3] w-full rounded-t-2xl object-cover" />
        <div className="space-y-4 p-4">
          <div>
            <DialogTitle className="text-xl font-extrabold">{offer.title} · {offer.shopName}</DialogTitle>
            <DialogDescription className="mt-0.5">The whole meal for just ₹{price}</DialogDescription>
            {dates && (
              <span className="mt-2 inline-flex items-center gap-1 rounded-full bg-green-700 px-2.5 py-0.5 text-xs font-bold text-white">
                🎄 Only on {dates}
              </span>
            )}
          </div>

          <div className="rounded-xl border bg-muted/40">
            <div className="flex justify-between border-b px-3 py-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              <span>Item</span>
              <span>Qty</span>
            </div>
            {offer.items.map((i) => (
              <div key={i.name} className="flex items-center justify-between px-3 py-2 text-sm">
                <span className="font-medium">{i.name}</span>
                <span className="tabular-nums text-muted-foreground">× {i.quantity}</span>
              </div>
            ))}
            <div className="flex items-end justify-between border-t px-3 py-2.5">
              <div>
                <p className="text-sm font-bold">Combo price</p>
                {regular > price && (
                  <p className="text-[11px] text-green-700 dark:text-green-400">{offer.regularNote || "Burger + fries alone cost"} ₹{regular}</p>
                )}
              </div>
              <p className="text-2xl font-black text-green-700 dark:text-green-400">₹{price}</p>
            </div>
          </div>

          <Button className="h-12 w-full gap-2 bg-green-600 text-base font-bold hover:bg-green-700" disabled={phase !== "live" || !dish || closed} onClick={addToCart}>
            {isLoading ? <Loader2 className="h-5 w-5 animate-spin" /> : <ShoppingCart className="h-5 w-5" />}
            {phase === "upcoming" ? `Order on ${dates}` : phase === "ended" ? "This offer has ended" : closed ? `${offer.shopName} is closed now` : !dish && !isLoading ? "Offer not available right now" : inCart ? "Go to cart" : `Add to cart · ₹${price}`}
          </Button>

          <div className="grid grid-cols-2 gap-2">
            <Button variant="outline" className="h-11 gap-2" disabled={!!sharing} onClick={() => share("share")}>
              {sharing === "share" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Share2 className="h-4 w-4" />}
              Share offer
            </Button>
            <Button
              className="h-11 gap-2 border-0 bg-gradient-to-r from-[#f58529] via-[#dd2a7b] to-[#8134af] text-white hover:opacity-90"
              disabled={!!sharing}
              onClick={() => share("story")}
            >
              {sharing === "story" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Instagram className="h-4 w-4" />}
              Instagram Story
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
