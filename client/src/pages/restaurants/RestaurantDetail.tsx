import { gstPercentOf, gstNote } from "@shared/gst";
import { SharedDishSheet, useSharedDish } from "@/components/restaurants/SharedDishSheet";
import { badgeText, orderCountText, useDishHighlights } from "@/components/restaurants/dish-highlights";
import { useShareFocus } from "@/hooks/use-share-focus";
import { useState, useEffect, useRef, useMemo } from "react";
import CoinCartStrip from "@/components/coins/CoinCartStrip";
import { FAST_DELIVERY_MINUTES } from "@shared/fast-delivery";
import { useRoute, Link } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Input } from "@/components/ui/input"; // Import Input
import { Separator } from "@/components/ui/separator"; // Import Separator
import { ArrowLeft, Star, MapPin, Search, Clock, ShieldCheck, Share2, Heart, Info, X, UtensilsCrossed, SlidersHorizontal, Check, ChevronDown } from "lucide-react";
import { FoodItemCard } from "@/components/restaurants/FoodItemCard";
import { MenuOfferCard, MenuOfferPeek, useMenuOffers } from "@/components/offers/MenuOffers";
import { ProviderReviews } from "@/components/restaurants/ProviderReviews";
import { useCartStore } from "@/hooks/use-cart-store";
import { useDeliveryEstimate } from "@/hooks/use-delivery-address";
import { formatDistance } from "@/lib/location";
import { trackEvent, FacebookStandardEvent } from "@/lib/facebook-pixel";
import type { RestaurantMenuItem, ServiceProvider } from "@shared/schema";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";

// Helper components for placeholder tabs
const OverviewTab = ({ restaurant }: { restaurant: ServiceProvider }) => (
    <div className="p-4 space-y-6">
        <div>
            <h3 className="text-lg font-bold mb-2">About this place</h3>
            <p className="text-muted-foreground text-sm leading-relaxed">
                {restaurant.description || "A wonderful dining experience waiting for you."}
            </p>
        </div>
        <Separator />
        <div className="grid grid-cols-2 gap-4">
            <div>
                <h4 className="font-semibold mb-1 text-sm">Cuisines</h4>
                <div className="flex flex-wrap gap-2">
                    {restaurant.specializations?.map(s => (
                        <Badge key={s} variant="outline" className="text-xs font-normal">{s}</Badge>
                    ))}
                </div>
            </div>
            {(restaurant as any).costForTwo ? (
                <div>
                    <h4 className="font-semibold mb-1 text-sm">Average Cost</h4>
                    <p className="text-sm text-muted-foreground">₹{(restaurant as any).costForTwo} for two people (approx.)</p>
                </div>
            ) : null}
        </div>
        <div className="bg-blue-50 p-4 rounded-lg flex items-start gap-3">
            <ShieldCheck className="h-5 w-5 text-blue-600 mt-0.5" />
            <div>
                <h5 className="font-bold text-blue-800 text-sm">Safety Precautions</h5>
                <p className="text-xs text-blue-600 mt-1">
                    Restaurant partners follow all safety protocols, including regular temperature checks and sanitization.
                </p>
            </div>
        </div>
    </div>
);

export default function RestaurantDetail() {
  // Opened from a share link: scroll to the shared dish.
  useShareFocus("item");
    const [, params] = useRoute("/restaurants/:id");
    const [selectedImage, setSelectedImage] = useState<string | null>(null);
    const id = params?.id;
    const { addItem, items, removeItem, updateQuantity } = useCartStore();
    const [searchQuery, setSearchQuery] = useState("");
    const [dietaryFilter, setDietaryFilter] = useState<"all" | "veg" | "non-veg">("all");
    const [activeCategory, setActiveCategory] = useState<string>("");
    const [isMenuSheetOpen, setIsMenuSheetOpen] = useState(false);
    const categoryPillsRef = useRef<HTMLDivElement>(null);

    const { data: restaurant, isLoading: loadingRest } = useQuery<ServiceProvider>({
        queryKey: ["restaurant", id],
        queryFn: () => apiRequest("GET", `/api/service-providers/${id}`).then(res => res.json()),
        enabled: !!id
    });

    const deliveryEstimate = useDeliveryEstimate(restaurant);

    // Combo offers shown as ads in the menu (this restaurant's own offer first).
    const menuOffers = useMenuOffers(id);
    const { data: menuItems, isLoading: loadingMenu } = useQuery<RestaurantMenuItem[]>({
        queryKey: ["restaurantMenu", id],
        queryFn: () => apiRequest("GET", `/api/restaurant-menu-items?providerId=${id}`).then(res => res.json()),
        enabled: !!id
    });

    // Opened from a share link: the shared dish pops up.
    const shared = useSharedDish(menuItems);
    const sharedHighlight = useDishHighlights()[shared.dish?.id || ""];

    const hasVeg = useMemo(() => menuItems?.some(i => i.isVeg) ?? false, [menuItems]);
    const hasNonVeg = useMemo(() => menuItems?.some(i => !i.isVeg) ?? false, [menuItems]);
    const showDietaryToggle = hasVeg && hasNonVeg;

    // Compute filtered items unconditionally
    const filteredItems = useMemo(() => {
        return menuItems?.filter(item => {
            const matchesSearch = item.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
                item.category?.toLowerCase().includes(searchQuery.toLowerCase());
            if (!matchesSearch) return false;
            if (dietaryFilter === "veg") return item.isVeg === true;
            if (dietaryFilter === "non-veg") return item.isVeg === false;
            return true;
        }) || [];
    }, [menuItems, searchQuery, dietaryFilter]);

    // Group items by category unconditionally
    const groupedItems = useMemo(() => {
        return filteredItems.reduce((acc, item) => {
            const cat = item.category || "Recommended";
            if (!acc[cat]) acc[cat] = [];
            acc[cat].push(item);
            return acc;
        }, {} as Record<string, RestaurantMenuItem[]>);
    }, [filteredItems]);

    const isCafeOfJoy = restaurant?.businessName?.toLowerCase().includes('cafe of joy');
    const sortedCategoryEntries = useMemo(() => {
        return Object.entries(groupedItems).sort(([catA], [catB]) => {
            if (isCafeOfJoy) {
                const isPastaA = catA.toLowerCase().includes('pasta');
                const isPastaB = catB.toLowerCase().includes('pasta');
                if (isPastaA && !isPastaB) return -1;
                if (!isPastaA && isPastaB) return 1;
            }
            return 0;
        });
    }, [groupedItems, isCafeOfJoy]);

    // Track ViewContent for Meta Ads when restaurant loads (MUST be before early return)
    useEffect(() => {
      if (restaurant) {
        trackEvent(FacebookStandardEvent.ViewContent, {
          content_name: restaurant.businessName,
          content_ids: [String(restaurant.id)],
          content_type: 'restaurant',
          content_category: 'restaurant',
        });
      }
    }, [restaurant]);

    // Auto-detect active category on scroll and sync horizontal pill position (MUST be before early return)
    useEffect(() => {
        if (sortedCategoryEntries.length === 0) return;

        if (sortedCategoryEntries[0]) {
            const hasCurrent = sortedCategoryEntries.some(([cat]) => cat === activeCategory);
            if (!hasCurrent) {
                setActiveCategory(sortedCategoryEntries[0][0]);
            }
        }

        const handleScroll = () => {
            const scrollY = window.pageYOffset;
            const headerOffset = 195;

            for (let i = sortedCategoryEntries.length - 1; i >= 0; i--) {
                const [cat] = sortedCategoryEntries[i];
                const el = document.getElementById(`cat-${cat}`);
                if (el) {
                    const top = el.getBoundingClientRect().top + scrollY;
                    if (scrollY >= top - headerOffset) {
                        setActiveCategory(cat);
                        const pill = document.getElementById(`pill-${cat}`);
                        if (pill && categoryPillsRef.current) {
                            const container = categoryPillsRef.current;
                            const pillLeft = pill.offsetLeft;
                            const pillWidth = pill.offsetWidth;
                            const containerWidth = container.offsetWidth;
                            container.scrollTo({
                                left: pillLeft - containerWidth / 2 + pillWidth / 2,
                                behavior: "smooth"
                            });
                        }
                        break;
                    }
                }
            }
        };

        window.addEventListener("scroll", handleScroll, { passive: true });
        return () => window.removeEventListener("scroll", handleScroll);
    }, [sortedCategoryEntries]);

    // Smooth scroll to category items with animated scroll
    const scrollToCategory = (cat: string) => {
        setActiveCategory(cat);
        setIsMenuSheetOpen(false);

        const element = document.getElementById(`cat-${cat}`);
        if (element) {
            const headerOffset = 180;
            const elementPosition = element.getBoundingClientRect().top;
            const offsetPosition = elementPosition + window.pageYOffset - headerOffset;

            window.scrollTo({
                top: offsetPosition,
                behavior: "smooth"
            });
        }
    };

    // Safe early return ONLY AFTER all hooks are declared
    if (loadingRest || !restaurant) {
        return (
            <div className="min-h-screen animate-pulse bg-background">
                <div className="h-64 bg-muted" />
                <div className="max-w-4xl mx-auto p-4 space-y-4">
                    <div className="h-8 w-1/2 bg-muted rounded" />
                    <div className="h-4 w-1/4 bg-muted rounded" />
                </div>
            </div>
        );
    }

    const getQuantity = (itemId: string) => items.find(i => i.id === itemId)?.quantity || 0;

    const handleAdd = (item: RestaurantMenuItem) => {
        // Prevent adding items if restaurant is closed
        if (restaurant.isAvailable === false) {
            return;
        }
        addItem({
            id: item.id,
            name: item.name,
            price: parseFloat(item.price.toString()),
            imageUrl: item.imageUrl || undefined,
            providerId: restaurant.id,
            itemType: 'restaurant',
        });
        // Track AddToCart for Meta Ads
        trackEvent(FacebookStandardEvent.AddToCart, {
            content_name: item.name,
            content_ids: [String(item.id)],
            content_type: 'product',
            value: parseFloat(item.price.toString()),
            currency: 'INR',
        });
    };

    const isRestaurantClosed = restaurant.isAvailable === false;

    return (
        <div className="min-h-screen bg-background pb-20">
            <SharedDishSheet
                dish={shared.dish as any}
                open={shared.open}
                onOpenChange={shared.setOpen}
                shopName={restaurant.businessName}
                quantity={shared.dish ? getQuantity(shared.dish.id) : 0}
                onAdd={() => shared.dish && handleAdd(shared.dish)}
                onRemove={() => {
                    if (!shared.dish) return;
                    if (getQuantity(shared.dish.id) === 1) removeItem(shared.dish.id);
                    else updateQuantity(shared.dish.id, getQuantity(shared.dish.id) - 1);
                }}
                closed={isRestaurantClosed}
                badge={sharedHighlight ? badgeText(sharedHighlight) : null}
                orderCount={orderCountText(sharedHighlight?.orderCount)}
            />
            {/* Closed Restaurant Banner */}
            {isRestaurantClosed && (
                <div className="sticky top-0 z-50 bg-red-600 text-white pb-3 pt-[calc(0.75rem+env(safe-area-inset-top))] px-4 text-center shadow-lg">
                    <div className="flex items-center justify-center gap-2">
                        <div className="w-3 h-3 rounded-full bg-white animate-pulse" />
                        <span className="font-bold">🔴 This restaurant is currently CLOSED</span>
                    </div>
                    <p className="text-sm opacity-90 mt-1">Orders cannot be placed at this time. Please check back later.</p>
                </div>
            )}

            {/* Sticky Header */}
            <div className="sticky top-0 z-40 bg-background border-b shadow-sm pt-[env(safe-area-inset-top)]">
                <div className="max-w-5xl mx-auto px-4 h-16 flex items-center gap-4">
                    <Link href="/restaurants">
                        <Button variant="ghost" size="icon">
                            <ArrowLeft className="h-5 w-5" />
                        </Button>
                    </Link>
                    <div className="flex-1 min-w-0">
                        <h1 className="font-bold text-lg truncate">{restaurant.businessName}</h1>
                        <p className="text-xs text-muted-foreground truncate">{restaurant.address}</p>
                    </div>
                    <Button variant="ghost" size="icon"><Search className="h-5 w-5" /></Button>
                    <Button variant="ghost" size="icon"><Share2 className="h-5 w-5" /></Button>
                </div>
            </div>
            
            {/* Conditionally hide Restaurant Hero Banner for bakeries/cake shops as requested */}
            {!(restaurant.specializations?.some(s => s.toLowerCase().includes('cake') || s.toLowerCase().includes('bakery'))) && (
                <div className="relative h-48 md:h-72 w-full bg-muted overflow-hidden">
                    {restaurant.profileImageUrl ? (
                        <img loading="lazy" decoding="async" 
                            src={restaurant.profileImageUrl} 
                            alt={restaurant.businessName} 
                            className="w-full h-full object-cover"
                            onClick={() => setSelectedImage(restaurant.profileImageUrl)}
                        />
                    ) : (
                        <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-gray-200 to-gray-300">
                            <UtensilsCrossed className="h-16 w-16 text-gray-400 opacity-20" />
                        </div>
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent" />
                    <div className="absolute bottom-4 left-4 right-4 text-white">
                        <h1 className="text-3xl font-extrabold drop-shadow-lg">{restaurant.businessName}</h1>
                        <div className="flex items-center gap-2 mt-1 drop-shadow-md">
                            <Badge variant="secondary" className="bg-white/90 text-primary font-bold">
                                {restaurant.rating || "4.2"} ★
                            </Badge>
                            <span className="text-sm font-medium">{restaurant.specializations?.join(", ")}</span>
                        </div>
                    </div>
                </div>
            )}
            
            <div className="max-w-5xl mx-auto">
                {/* Restaurant Basic Info (Additional details) */}
                <div className="p-4 space-y-4">
                    <div className="flex justify-between items-start">
                        <div className="flex-1">
                            <p className="text-muted-foreground text-sm flex items-center gap-1">
                                <MapPin className="h-3 w-3" /> {restaurant.address}
                            </p>
                            <div className="flex items-center gap-2 mt-2 text-xs text-muted-foreground">
                                {isRestaurantClosed ? (
                                    <span className="flex items-center gap-1 text-red-600 font-bold bg-red-50 px-2 py-0.5 rounded">
                                        <Clock className="h-3 w-3" />
                                        Currently Closed
                                    </span>
                                ) : (
                                    <>
                                        <span className="flex items-center gap-1 text-green-600 font-bold bg-green-50 px-2 py-0.5 rounded">
                                            <Clock className="h-3 w-3" />
                                            {deliveryEstimate ? `${deliveryEstimate.minutes} mins` : `${FAST_DELIVERY_MINUTES} mins`}
                                        </span>
                                        {deliveryEstimate && (
                                            <span className="font-medium">{formatDistance(deliveryEstimate.distanceKm)} away</span>
                                        )}
                                    </>
                                )}
                            </div>
                        </div>
                        <div className="flex flex-col items-center bg-green-700/10 px-3 py-2 rounded-xl">
                            <span className="flex items-center gap-1 text-green-700 font-extrabold text-xl">
                                {Number(restaurant.rating) > 0 ? Number(restaurant.rating).toFixed(1) : "New"}<Star className="h-4 w-4 fill-green-700 underline-offset-4" />
                            </span>
                            <div className="h-[1px] w-full bg-green-700/20 my-1" />
                            <span className="text-[10px] font-bold text-green-700 uppercase tracking-tighter">{restaurant.reviewCount ? `${restaurant.reviewCount} rating${restaurant.reviewCount > 1 ? "s" : ""}` : "No ratings yet"}</span>
                        </div>
                    </div>
                </div>

                <div className="h-2 bg-muted/20" />

                <Tabs defaultValue="order" className="w-full">
                    <TabsList className="w-full justify-start h-12 rounded-none bg-background border-b px-4 gap-6">
                        <TabsTrigger value="overview" className="data-[state=active]:bg-transparent data-[state=active]:shadow-none data-[state=active]:border-b-2 data-[state=active]:border-primary data-[state=active]:text-primary rounded-none px-0 font-bold text-muted-foreground">Overview</TabsTrigger>
                        <TabsTrigger value="order" className="data-[state=active]:bg-transparent data-[state=active]:shadow-none data-[state=active]:border-b-2 data-[state=active]:border-primary data-[state=active]:text-primary rounded-none px-0 font-bold text-muted-foreground">Order Online</TabsTrigger>
                        <TabsTrigger value="reviews" className="data-[state=active]:bg-transparent data-[state=active]:shadow-none data-[state=active]:border-b-2 data-[state=active]:border-primary data-[state=active]:text-primary rounded-none px-0 font-bold text-muted-foreground">Reviews</TabsTrigger>
                        <TabsTrigger value="photos" className="data-[state=active]:bg-transparent data-[state=active]:shadow-none data-[state=active]:border-b-2 data-[state=active]:border-primary data-[state=active]:text-primary rounded-none px-0 font-bold text-muted-foreground">Photos</TabsTrigger>
                    </TabsList>

                    <TabsContent value="order" className="m-0 min-h-[60vh]">
                        {gstPercentOf(restaurant) > 0 && (
                            <div className="mx-4 mt-3 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-200">
                                ℹ️ {gstNote(restaurant.businessName, gstPercentOf(restaurant))}
                            </div>
                        )}
                        {/* Sticky Search & Category Navigation Bar (Always Accessible on Mobile) */}
                        <div className="sticky top-[calc(4rem+env(safe-area-inset-top))] z-30 bg-background/95 backdrop-blur-md border-b shadow-sm">
                            {/* Search in Menu + Categories Filter Button */}
                            <div className="px-4 pt-3 pb-2 flex items-center gap-2">
                                <div className="relative flex-1">
                                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                                    <Input
                                        placeholder="Search for dishes..."
                                        className="pl-9 bg-muted/40 border-none rounded-xl h-10 text-sm focus-visible:ring-1"
                                        value={searchQuery}
                                        onChange={(e) => setSearchQuery(e.target.value)}
                                    />
                                </div>

                                {/* Quick Categories Filter Sheet (Mobile Drawer) */}
                                {sortedCategoryEntries.length > 0 && (
                                    <Sheet open={isMenuSheetOpen} onOpenChange={setIsMenuSheetOpen}>
                                        <SheetTrigger asChild>
                                            <Button
                                                variant="outline"
                                                size="sm"
                                                className="h-10 px-3 rounded-xl border-muted-foreground/20 font-bold text-xs flex items-center gap-1.5 shrink-0 bg-background shadow-xs hover:bg-muted"
                                            >
                                                <SlidersHorizontal className="h-3.5 w-3.5 text-primary" />
                                                <span className="hidden sm:inline">Categories</span>
                                                <Badge variant="secondary" className="h-5 px-1.5 text-[10px] font-bold">
                                                    {sortedCategoryEntries.length}
                                                </Badge>
                                            </Button>
                                        </SheetTrigger>
                                        <SheetContent side="bottom" className="max-h-[75vh] rounded-t-2xl px-4 py-5 z-50">
                                            <SheetHeader className="pb-3 border-b">
                                                <div className="flex items-center justify-between">
                                                    <SheetTitle className="text-base font-extrabold flex items-center gap-2">
                                                        <UtensilsCrossed className="h-4 w-4 text-primary" />
                                                        Menu Categories
                                                    </SheetTitle>
                                                    <span className="text-xs text-muted-foreground font-medium">
                                                        {filteredItems.length} dishes
                                                    </span>
                                                </div>
                                            </SheetHeader>
                                            <div className="py-3 space-y-1 overflow-y-auto max-h-[55vh]">
                                                {sortedCategoryEntries.map(([cat, catItems]) => (
                                                    <button
                                                        key={cat}
                                                        onClick={() => scrollToCategory(cat)}
                                                        className={`w-full flex items-center justify-between p-3 rounded-xl text-left transition-all ${
                                                            activeCategory === cat
                                                                ? "bg-primary/10 text-primary font-bold"
                                                                : "hover:bg-muted text-foreground/80 font-medium"
                                                        }`}
                                                    >
                                                        <span className="text-sm">{cat}</span>
                                                        <div className="flex items-center gap-2">
                                                            <span className="text-xs text-muted-foreground font-semibold">
                                                                {catItems.length}
                                                            </span>
                                                            {activeCategory === cat && (
                                                                <Check className="h-4 w-4 text-primary shrink-0" />
                                                            )}
                                                        </div>
                                                    </button>
                                                ))}
                                            </div>
                                        </SheetContent>
                                    </Sheet>
                                )}
                            </div>

                            {/* Veg / Non-Veg Dietary Filter Buttons */}
                            {showDietaryToggle && (
                                <div className="flex items-center gap-2 px-4 pb-2 pt-0.5 border-b border-border/30">
                                    <button
                                        type="button"
                                        onClick={() => setDietaryFilter("all")}
                                        className={`px-3 py-1 rounded-full text-xs font-bold transition-all ${
                                            dietaryFilter === "all"
                                                ? "bg-foreground text-background shadow-xs"
                                                : "bg-muted/70 text-muted-foreground hover:bg-muted"
                                        }`}
                                    >
                                        All Items
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setDietaryFilter("veg")}
                                        className={`px-3 py-1 rounded-full text-xs font-bold transition-all flex items-center gap-1.5 ${
                                            dietaryFilter === "veg"
                                                ? "bg-green-600 text-white shadow-xs"
                                                : "bg-green-50 text-green-700 border border-green-200 hover:bg-green-100 dark:bg-green-950/40 dark:text-green-300 dark:border-green-800"
                                        }`}
                                    >
                                        <span className={`w-2 h-2 rounded-full ${dietaryFilter === "veg" ? "bg-white" : "bg-green-600 dark:bg-green-400"}`} />
                                        Veg Only
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setDietaryFilter("non-veg")}
                                        className={`px-3 py-1 rounded-full text-xs font-bold transition-all flex items-center gap-1.5 ${
                                            dietaryFilter === "non-veg"
                                                ? "bg-red-600 text-white shadow-xs"
                                                : "bg-red-50 text-red-700 border border-red-200 hover:bg-red-100 dark:bg-red-950/40 dark:text-red-300 dark:border-red-800"
                                        }`}
                                    >
                                        <span className={`w-2 h-2 rounded-full ${dietaryFilter === "non-veg" ? "bg-white" : "bg-red-600 dark:bg-red-400"}`} />
                                        Non-Veg Only
                                    </button>
                                </div>
                            )}

                            {/* Horizontal Category Chips (Mobile & Desktop) */}
                            {sortedCategoryEntries.length > 0 && (
                                <div
                                    ref={categoryPillsRef}
                                    className="flex items-center gap-2 overflow-x-auto px-4 pb-2.5 pt-0.5 scrollbar-none no-scrollbar scroll-smooth"
                                >
                                    {sortedCategoryEntries.map(([cat, catItems]) => (
                                        <button
                                            key={cat}
                                            id={`pill-${cat}`}
                                            onClick={() => scrollToCategory(cat)}
                                            className={`shrink-0 px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all duration-200 flex items-center gap-1.5 active:scale-95 ${
                                                activeCategory === cat
                                                    ? "bg-primary text-primary-foreground shadow-sm scale-[1.02]"
                                                    : "bg-muted/70 text-muted-foreground hover:bg-muted hover:text-foreground"
                                            }`}
                                        >
                                            <span>{cat}</span>
                                            <span
                                                className={`text-[10px] px-1.5 py-0.5 rounded-full ${
                                                    activeCategory === cat
                                                        ? "bg-white/20 text-white font-bold"
                                                        : "bg-background/80 text-muted-foreground font-medium"
                                                }`}
                                            >
                                                {catItems.length}
                                            </span>
                                        </button>
                                    ))}
                                </div>
                            )}
                        </div>

                        <div className="flex relative">
                            {/* Sidebar Categories (Desktop) */}
                            <div className="w-1/4 hidden md:block sticky top-[calc(9rem+env(safe-area-inset-top))] h-[calc(100vh-10rem)] overflow-y-auto border-r p-2 space-y-1">
                                <p className="px-3 py-2 text-xs font-extrabold uppercase text-muted-foreground tracking-wider">
                                    Categories ({sortedCategoryEntries.length})
                                </p>
                                {sortedCategoryEntries.map(([cat, catItems]) => (
                                    <button
                                        key={cat}
                                        onClick={() => scrollToCategory(cat)}
                                        className={`w-full text-left py-2.5 px-3 rounded-lg text-sm font-medium transition-colors flex items-center justify-between ${
                                            activeCategory === cat
                                                ? "text-primary bg-primary/10 font-bold border-l-2 border-primary"
                                                : "text-muted-foreground hover:text-primary hover:bg-accent"
                                        }`}
                                    >
                                        <span className="truncate">{cat}</span>
                                        <span className="text-xs text-muted-foreground ml-2 shrink-0">({catItems.length})</span>
                                    </button>
                                ))}
                            </div>

                            {/* Menu Items List */}
                            <div className="flex-1 pb-20">
                                {sortedCategoryEntries.length === 0 ? (
                                    <div className="flex flex-col items-center justify-center py-12 text-center text-muted-foreground">
                                        <div className="w-16 h-16 bg-muted rounded-full flex items-center justify-center mb-4">
                                            <Search className="h-8 w-8 opacity-50" />
                                        </div>
                                        <p>No menu items found.</p>
                                    </div>
                                ) : (
                                    sortedCategoryEntries.map(([category, catItems], catIndex) => (
                                        <div key={category} id={`cat-${category}`} className="scroll-mt-44">
                                            <div className="flex items-center justify-between px-4 py-5 border-b bg-muted/5">
                                                <h3 className="font-extrabold text-lg flex items-center gap-2">
                                                    {category}
                                                    <Badge variant="outline" className="text-xs font-normal">
                                                        {catItems.length}
                                                    </Badge>
                                                </h3>
                                            </div>
                                            {catItems.map((item, itemIndex) => (
                                                <div key={item.id} className="contents">
                                                {/* Offer ad after the 3rd dish of the first category (after the category if it has fewer) */}
                                                {catIndex === 0 && !searchQuery && menuOffers[0] && catItems.length >= 4 && itemIndex === 3 && (
                                                    <MenuOfferCard offer={menuOffers[0]} ownShop={menuOffers[0].providerId === id} />
                                                )}
                                                <FoodItemCard
                                                    key={item.id}
                                                    item={item}
                                                    quantity={getQuantity(item.id)}
                                                    onAdd={() => handleAdd(item)}
                                                    onRemove={() => {
                                                        if (getQuantity(item.id) === 1) removeItem(item.id);
                                                        else updateQuantity(item.id, getQuantity(item.id) - 1);
                                                    }}
                                                    disabled={isRestaurantClosed}
                                                    shareKind="food"
                                                    shopName={restaurant?.businessName}
                                                />
                                                </div>
                                            ))}
                                            {catIndex === 0 && !searchQuery && menuOffers[0] && catItems.length < 4 && (
                                                <MenuOfferCard offer={menuOffers[0]} ownShop={menuOffers[0].providerId === id} />
                                            )}
                                            <div className="h-3 bg-muted/10" />
                                        </div>
                                    ))
                                )}
                            </div>
                        </div>

                        {/* Offer bar that slides up once the customer has scrolled down the menu */}
                        {sortedCategoryEntries.length > 0 && items.length === 0 && (menuOffers[1] || menuOffers[0]) && (
                            <MenuOfferPeek offer={menuOffers[1] || menuOffers[0]} />
                        )}

                        {/* Floating Mobile Quick Menu Button */}
                        {sortedCategoryEntries.length > 0 && items.length === 0 && (
                            <div className="fixed bottom-[calc(5rem+env(safe-area-inset-bottom))] right-4 z-30 md:hidden animate-in fade-in zoom-in duration-200">
                                <Button
                                    onClick={() => setIsMenuSheetOpen(true)}
                                    className="rounded-full bg-slate-950/90 text-white hover:bg-slate-900 shadow-2xl backdrop-blur-md border border-white/20 px-4 h-11 flex items-center gap-2 font-bold text-xs"
                                >
                                    <UtensilsCrossed className="h-4 w-4 text-primary" />
                                    <span>Menu</span>
                                    <Badge className="bg-primary text-primary-foreground text-[10px] h-4 px-1.5">
                                        {sortedCategoryEntries.length}
                                    </Badge>
                                </Button>
                            </div>
                        )}
                    </TabsContent>

                    <TabsContent value="overview">
                        <OverviewTab restaurant={restaurant} />
                    </TabsContent>
                    <TabsContent value="reviews">
                        <ProviderReviews providerId={restaurant.id} />
                    </TabsContent>
                    <TabsContent value="photos" className="m-0 p-4">
                        {(() => {
                            const allPhotos = [
                                ...(restaurant.profileImageUrl ? [restaurant.profileImageUrl] : []),
                                ...(restaurant.galleryImages || [])
                            ];
                            
                            return allPhotos.length > 0 ? (
                                <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
                                    {allPhotos.map((img, index) => (
                                        <div 
                                            key={index} 
                                            className="aspect-square rounded-xl overflow-hidden cursor-pointer hover:shadow-md transition-all border shadow-sm group"
                                            onClick={() => setSelectedImage(img)}
                                        >
                                            <img loading="lazy" decoding="async" 
                                                src={img} 
                                                alt={`${restaurant.businessName} photo ${index + 1}`} 
                                                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                                            />
                                            {index === 0 && restaurant.profileImageUrl === img && (
                                                <div className="absolute top-2 left-2 bg-primary/90 text-white text-[10px] font-extrabold px-1.5 py-0.5 rounded shadow-sm">
                                                    FEATURED
                                                </div>
                                            )}
                                        </div>
                                    ))}
                                </div>
                            ) : (
                                <div className="flex flex-col items-center justify-center py-20 text-center text-muted-foreground border-2 border-dashed rounded-2xl bg-muted/5">
                                    <Info className="h-12 w-12 opacity-20 mb-4" />
                                    <h3 className="font-bold text-lg text-foreground/80">No photos available</h3>
                                    <p className="text-sm max-w-[250px] mx-auto mt-1">Images of decor and food uploaded by the restaurant will appear here.</p>
                                </div>
                            );
                        })()}
                    </TabsContent>
                </Tabs>
            </div>

            {/* Floating Cart Button */}
            {items.length > 0 && (
                <div className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] left-4 right-4 z-40 md:left-auto md:right-8 md:bottom-8 md:w-96">
                    <CoinCartStrip cartTotal={items.reduce((a, b) => a + b.price * b.quantity, 0)} />
                    <Link href="/checkout">
                        <Button className="w-full h-14 rounded-xl shadow-2xl bg-green-600 hover:bg-green-700 text-white flex justify-between items-center px-4 animate-in slide-in-from-bottom-5">
                            <div className="flex flex-col items-start">
                                <span className="text-xs font-medium uppercase tracking-wider">{items.reduce((a, b) => a + b.quantity, 0)} {items.reduce((a, b) => a + b.quantity, 0) === 1 ? "ITEM" : "ITEMS"}</span>
                                <span className="font-bold text-lg">₹{items.reduce((a, b) => a + b.price * b.quantity, 0)}</span>
                            </div>
                            <span className="font-bold flex items-center gap-2">
                                View Cart <ArrowLeft className="h-4 w-4 rotate-180" />
                            </span>
                        </Button>
                    </Link>
                </div>
            )}
            {/* Full-Screen Image Modal */}
            {selectedImage && (
                <div 
                    className="fixed inset-0 z-[100] flex items-center justify-center bg-black/90 backdrop-blur-md transition-opacity duration-300"
                    onClick={() => setSelectedImage(null)}
                >
                    <div className="relative max-w-5xl w-full h-[90vh] p-4 flex items-center justify-center">
                        <Button
                            variant="ghost"
                            size="icon"
                            className="absolute top-4 right-4 text-white hover:bg-white/20 rounded-full h-12 w-12 z-50 scale-125 transition-transform active:scale-95"
                            onClick={(e) => {
                                e.stopPropagation();
                                setSelectedImage(null);
                            }}
                        >
                            <X className="h-8 w-8" />
                        </Button>
                        <img loading="lazy" decoding="async" 
                            src={selectedImage} 
                            alt="Restaurant gallery full screen" 
                            className="max-h-full max-w-full object-contain rounded-lg shadow-2xl animate-in zoom-in-95 duration-200"
                            onClick={(e) => e.stopPropagation()} 
                        />
                    </div>
                </div>
            )}
        </div>
    );
}
