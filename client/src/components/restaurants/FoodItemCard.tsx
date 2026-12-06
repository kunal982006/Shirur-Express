import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Plus, Minus } from "lucide-react";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { memo, useState } from "react";
import type { RestaurantMenuItem } from "@shared/schema";
import { badgeText, orderCountText, DishExtrasDialog, useDishHighlights } from "./dish-highlights";
import { ShareItemButton } from "@/components/ShareItemButton";

interface FoodItemCardProps {
    item: RestaurantMenuItem;
    quantity: number;
    onAdd: () => void;
    onRemove: () => void;
    disabled?: boolean;
    /** Restaurant dish ("food") or street food stall item ("street"), for the share link. */
    shareKind?: "food" | "street";
    shopName?: string;
}

function FoodItemCardInner({ item, quantity, onAdd, onRemove, disabled = false, shareKind, shopName }: FoodItemCardProps) {
    const isVeg = item.isVeg;
    // Same badge, 24-hour counter and add-on popup as the home screen cards.
    const highlight = useDishHighlights()[item.id];
    const badge = highlight ? badgeText(highlight) : null;
    const count = orderCountText(highlight?.orderCount);
    const [offerExtras, setOfferExtras] = useState(false);
    const handleAdd = () => {
        if (quantity === 0 && highlight?.accompaniments?.length) setOfferExtras(true);
        onAdd();
    };
    const image = item.imageUrl || "https://images.unsplash.com/photo-1546833999-b9f581a1996d?w=500&auto=format&fit=crop&q=60";

    return (
        <div data-share-id={item.id} className={`flex gap-4 p-4 border-b last:border-0 transition-colors ${disabled ? 'opacity-60 pointer-events-none' : 'hover:bg-accent/5'}`}>
            <div className="flex-1 space-y-2">
                <div className="flex items-start gap-2">
                    <div className={`mt-1.5 border-2 p-0.5 w-4 h-4 flex items-center justify-center ${isVeg ? 'border-green-600' : 'border-red-600'}`}>
                        <div className={`w-2 h-2 rounded-full ${isVeg ? 'bg-green-600' : 'bg-red-600'}`} />
                    </div>
                    <div>
                        <h4 className="font-bold text-base text-foreground">{item.name}</h4>
                        <div className="flex items-center gap-2">
                            <span className="text-sm font-semibold">₹{item.price}</span>
                            {badge && <Badge variant="secondary" className="h-4 whitespace-nowrap bg-orange-100 px-1.5 text-[10px] text-orange-700">{badge}</Badge>}
                        </div>
                    </div>
                </div>
                <p className="text-xs text-muted-foreground line-clamp-2 leading-relaxed">
                    {item.description || "A delicious preparation with authentic spices and fresh ingredients."}
                </p>
                {count && <p className="text-xs font-semibold text-orange-600">{count}</p>}
            </div>

            <div className="relative w-32 min-w-[128px]">
                <Dialog>
                    <DialogTrigger asChild>
                        <div className="w-32 h-24 rounded-xl overflow-hidden shadow-sm cursor-pointer hover:opacity-90 transition-opacity">
                            <img src={image} alt={item.name} loading="lazy" decoding="async" className="w-full h-full object-cover" />
                        </div>
                    </DialogTrigger>
                    <DialogContent className="max-w-4xl w-[95vw] p-0 border-none bg-transparent shadow-none [&>button]:right-2 [&>button]:top-2 [&>button]:text-white [&>button]:bg-black/40 [&>button]:backdrop-blur-md [&>button]:rounded-full [&>button]:h-10 [&>button]:w-10 [&>button]:scale-125 z-[100]">
                        <div className="fixed inset-0 bg-black/80 backdrop-blur-md -z-10" />
                        <img loading="lazy" decoding="async"
                            src={image}
                            alt={item.name}
                            className="w-full h-auto max-h-[90vh] object-contain rounded-lg shadow-2xl animate-in zoom-in-95 duration-300"
                        />
                    </DialogContent>
                </Dialog>
                {shareKind && shopName && (
                    <ShareItemButton
                        className="absolute right-1.5 top-1.5 z-10"
                        item={{
                            kind: shareKind,
                            id: item.id,
                            providerId: item.providerId,
                            name: item.name,
                            price: `₹${Number(item.price)}`,
                            shop: shopName,
                            description: item.description,
                            imageUrl: item.imageUrl,
                        }}
                    />
                )}

                <div className="absolute -bottom-2 left-1/2 -translate-x-1/2 shadow-lg bg-background rounded-lg border border-muted-foreground/20 z-10">
                    {disabled ? (
                        <div className="h-9 w-24 flex items-center justify-center text-xs font-medium text-red-500 bg-red-50 rounded-lg">
                            Closed
                        </div>
                    ) : quantity === 0 ? (
                        <Button
                            variant="ghost"
                            size="sm"
                            className="h-9 w-24 text-green-600 font-extrabold hover:text-green-700 hover:bg-green-50 uppercase tracking-wide bg-white"
                            onClick={handleAdd}
                        >
                            ADD
                        </Button>
                    ) : (
                        <div className="flex items-center h-9 w-24 bg-white rounded-lg justify-between px-1">
                            <Button variant="ghost" size="icon" className="h-full w-8 text-muted-foreground" onClick={onRemove}>
                                <Minus className="h-3 w-3" />
                            </Button>
                            <span className="font-bold text-green-600 text-sm">{quantity}</span>
                            <Button variant="ghost" size="icon" className="h-full w-8 text-green-600" onClick={handleAdd}>
                                <Plus className="h-3 w-3" />
                            </Button>
                        </div>
                    )}
                </div>
            </div>
            <DishExtrasDialog
                dish={offerExtras ? { name: item.name, accompaniments: highlight?.accompaniments } : null}
                onClose={() => setOfferExtras(false)}
            />
        </div>
    );
}

// A menu can hold a few hundred of these. Without this, every tap on ADD redrew
// the whole menu; now only the card whose quantity changed is redrawn.
// onAdd/onRemove are deliberately not compared (the pages pass new functions on
// every render), so they must only depend on the item, its quantity and the
// restaurant - which is all they use today.
export const FoodItemCard = memo(FoodItemCardInner, (prev, next) =>
    prev.quantity === next.quantity &&
    prev.disabled === next.disabled &&
    prev.item.id === next.item.id &&
    prev.item.name === next.item.name &&
    prev.item.price === next.item.price &&
    prev.item.imageUrl === next.item.imageUrl &&
    prev.item.description === next.item.description &&
    prev.item.isVeg === next.item.isVeg
);
