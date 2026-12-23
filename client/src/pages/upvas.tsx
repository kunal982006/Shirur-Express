// Ekadashi page: fasting dishes and fasting-friendly drinks from Shirur Express restaurants, in
// separate sections (food, lassi & taak, juices, milkshakes & mastani). Opened from the home
// carousel slide. The list is only there until 9 pm IST (see shared/ekadashi.ts).
import { useQuery } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { ShoppingBag } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FoodItemCard } from "@/components/restaurants/FoodItemCard";
import { useCartStore } from "@/hooks/use-cart-store";
import { useToast } from "@/hooks/use-toast";
import api from "@/lib/api";
import { EKADASHI_GROUPS, UPVAS_DAYS, currentUpvasDay } from "@shared/ekadashi";

export default function UpvasPage() {
  const [, navigate] = useLocation();
  const { toast } = useToast();
  const { items: cart, addItem, updateQuantity, removeItem } = useCartStore();
  const { data, isLoading } = useQuery<{ endsAt: number; items: any[] }>({
    queryKey: ["/api/ekadashi-specials"],
    queryFn: () => api.get("/ekadashi-specials").then((r) => r.data),
  });
  const items = data?.items || [];
  const day = currentUpvasDay() || UPVAS_DAYS[UPVAS_DAYS.length - 1];
  const quantity = (id: string) => cart.find((c: any) => c.id === id)?.quantity || 0;
  const cartCount = cart.reduce((total: number, c: any) => total + c.quantity, 0);

  const add = (item: any) => {
    addItem({ id: item.id, name: item.name, price: Number(item.price), imageUrl: item.imageUrl, providerId: item.providerId, itemType: "restaurant" });
    toast({ title: "Added to cart", description: item.name });
  };
  const remove = (item: any) => (quantity(item.id) <= 1 ? removeItem(item.id) : updateQuantity(item.id, -1));

  return (
    <div className="min-h-screen bg-amber-50/40 pb-32">
      <div className="bg-gradient-to-br from-orange-500 via-amber-500 to-yellow-400 px-4 pb-5 pt-4 text-white">
        <p className="text-3xl" aria-hidden>🙏</p>
        <h1 className="mt-1 text-2xl font-extrabold">आज उपवास आहे? काळजी नको!</h1>
        <p className="text-sm font-medium opacity-95">ताजे उपवासाचे पदार्थ, थेट तुमच्या दारी · {day.label}, फक्त आज {day.endsText} पर्यंत</p>
      </div>

      {isLoading ? (
        <p className="p-6 text-center text-sm text-muted-foreground">Loading…</p>
      ) : items.length === 0 ? (
        <div className="p-8 text-center">
          <p className="font-semibold">{day.name} स्पेशल संपले.</p>
          <Button className="mt-4" onClick={() => navigate("/")}>Home</Button>
        </div>
      ) : (
        <div className="mx-auto max-w-2xl space-y-4 px-3 pt-4">
          {EKADASHI_GROUPS.map(({ key, title }) => {
            const group = items.filter((item) => (item.group || "food") === key);
            if (!group.length) return null;
            return (
              <section key={key} className="overflow-hidden rounded-2xl border border-orange-100 bg-white shadow-sm">
                <h2 className="border-b border-orange-100 bg-orange-50 px-4 py-2.5 text-base font-extrabold text-orange-900">{title}</h2>
                {group.map((item) => (
                  <div key={item.id}>
                    <FoodItemCard
                      item={item}
                      quantity={quantity(item.id)}
                      onAdd={() => add(item)}
                      onRemove={() => remove(item)}
                      disabled={item.provider?.isAvailable === false}
                    />
                    <p className="-mt-2 px-4 pb-3 text-xs font-medium text-slate-500">{item.provider?.businessName}</p>
                  </div>
                ))}
              </section>
            );
          })}
        </div>
      )}

      {cartCount > 0 && (
        <div className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] left-3 right-3 z-40 mx-auto max-w-md">
          <Button className="h-14 w-full justify-between rounded-xl bg-slate-900 px-4 text-white hover:bg-slate-800" onClick={() => navigate("/checkout")}>
            <span className="flex items-center gap-2"><ShoppingBag className="h-4 w-4" /> {cartCount} item{cartCount !== 1 ? "s" : ""}</span>
            <span className="font-semibold">View cart →</span>
          </Button>
        </div>
      )}
    </div>
  );
}
