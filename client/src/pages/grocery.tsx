// G-Mart grocery shop, laid out like Blinkit/Zepto: a home screen with everyday items, then
// picture tiles in four sections (tabs jump to each), a tile page with sub-categories in a side rail, and smart search.
// Labels are English first with Marathi underneath, so everyone can find things easily.
import { useState, useEffect, useRef } from "react";
import { flushSync } from "react-dom";
import { useQuery, useInfiniteQuery } from "@tanstack/react-query";
import { useLocation, useSearch } from "wouter";
import { API_BASE_URL } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { MaintenancePopup } from "@/components/grocery/MaintenancePopup";
import ProductCard from "@/components/grocery/product-card";
import { GMART_HOURS_TEXT, GMART_MAINTENANCE_TEXT } from "@shared/gmart-hours";
import ShopkeeperButton from "@/components/gmart-ai/ShopkeeperButton";
import { useCartStore } from "@/hooks/use-cart-store";
import { useToast } from "@/hooks/use-toast";
import { ArrowLeft, Search, ShoppingBag, Loader2, AlertTriangle, X, ChevronRight } from "lucide-react";
import type { ServiceProvider, User, ServiceCategory, GroceryProduct } from "@shared/schema";
import {
  GROCERY_SECTIONS,
  GROCERY_TILES,
  GROCERY_DAILY,
  findGroceryTile,
  cleanProductName,
} from "@shared/grocery-taxonomy";

type GMartProvider = ServiceProvider & { user: User; category: ServiceCategory };
type ShelfInfo = { counts: Record<string, number>; images: Record<string, string> };

const PAGE_SIZE = 24;

const fetchGmartProvider = async (): Promise<GMartProvider | undefined> => {
  const res = await fetch(`${API_BASE_URL}/api/service-providers?category=grocery`);
  if (!res.ok) throw new Error("Failed to fetch GMart provider");
  const providers: GMartProvider[] = await res.json();
  return providers[0];
};

async function fetchProducts(providerId: string, opts: { search?: string; tile?: string; sub?: string }, offset: number) {
  const params = new URLSearchParams({ providerId, limit: String(PAGE_SIZE), offset: String(offset) });
  if (opts.search) params.set("search", opts.search);
  if (opts.tile) params.set("tile", opts.tile);
  if (opts.sub) params.set("sub", opts.sub);
  const res = await fetch(`${API_BASE_URL}/api/grocery-products?${params}`);
  if (!res.ok) throw new Error("Failed to fetch grocery products");
  return (await res.json()) as GroceryProduct[];
}

function ProductsLoading({ cols = 3 }: { cols?: number }) {
  return (
    <div className={`grid gap-2 ${cols === 2 ? "grid-cols-2 md:grid-cols-3 lg:grid-cols-4" : "grid-cols-3 md:grid-cols-4 lg:grid-cols-5"}`}>
      {[...Array(9)].map((_, i) => (
        <Card key={i} className="animate-pulse border-none shadow-none">
          <div className="aspect-square bg-gray-100 rounded-md mb-2" />
          <CardContent className="p-0">
            <div className="h-3 bg-gray-100 rounded w-3/4 mb-1" />
            <div className="h-3 bg-gray-100 rounded w-1/2" />
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

// One clear photo with its name: English in bold, Marathi large enough to read.
function PictureTile({ image, tint, en, mr, onClick }: { image: string; tint: string; en: string; mr: string; onClick: () => void }) {
  return (
    <button onClick={onClick} className="flex min-w-0 flex-col justify-start text-center active:scale-95 transition-transform">
      <span className="flex aspect-square w-full items-center justify-center overflow-hidden rounded-2xl" style={{ background: tint }}>
        <img src={`/grocery/${image}`} alt="" loading="lazy" className="h-[80%] w-[80%] object-contain mix-blend-multiply" />
      </span>
      <span className="mt-1.5 block text-[12.5px] font-bold leading-tight text-gray-900">{en}</span>
      <span className="mt-0.5 block text-[12px] font-medium leading-tight text-gray-600">{mr}</span>
    </button>
  );
}

const TILE_GRID = "grid grid-cols-4 sm:grid-cols-6 lg:grid-cols-8 gap-x-2.5 gap-y-4";

export default function Grocery() {
  const [, setLocation] = useLocation();
  const query = new URLSearchParams(useSearch());
  const tileSlug = query.get("tile") || "";
  const subSlug = query.get("sub") || "";
  const tile = tileSlug ? findGroceryTile(tileSlug) : undefined;

  const [searchQuery, setSearchQuery] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  // Search waits until typing pauses, so every key press doesn't start a new request.
  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(searchQuery.trim()), 250);
    return () => clearTimeout(t);
  }, [searchQuery]);

  const { items, addItem, updateQuantity, getTotalPrice, setPrices } = useCartStore();
  const { toast } = useToast();

  const { data: gmartProvider, isLoading: isLoadingProvider } = useQuery({
    queryKey: ["gmartProvider"],
    queryFn: fetchGmartProvider,
    staleTime: 1000 * 60 * 60,
  });
  const providerId = gmartProvider?.id;

  const { data: platformStatus } = useQuery<{ servicesEnabled?: boolean; groceryEnabled?: boolean; gmartWithinHours?: boolean; gmartMaintenance?: boolean }>({
    queryKey: ["/api/platform-status"],
    queryFn: async () => {
      const res = await fetch("/api/platform-status");
      if (!res.ok) return { servicesEnabled: true, groceryEnabled: false };
      return res.json();
    },
    refetchOnMount: "always",
    refetchInterval: 60 * 1000, // the shop opens and closes by itself while the page is open
  });
  const isGroceryClosed = platformStatus?.groceryEnabled === false || (gmartProvider ? !gmartProvider.isAvailable : true);
  const closedForNight = platformStatus?.gmartWithinHours === false;
  const maintenance = platformStatus?.gmartMaintenance === true;
  const closedText = maintenance ? GMART_MAINTENANCE_TEXT : closedForNight ? `Open every day from ${GMART_HOURS_TEXT}. Please order then.` : "Orders are paused for restocking. Please check back soon.";

  // Product counts per tile/sub-category, to hide empty ones, and a photo for each sub-category.
  const { data: shelf } = useQuery<ShelfInfo>({
    queryKey: ["groceryShelf", providerId],
    queryFn: async () => {
      const res = await fetch(`${API_BASE_URL}/api/grocery-shelf-counts?providerId=${providerId}`);
      if (!res.ok) throw new Error("Failed");
      return res.json();
    },
    enabled: !!providerId,
    staleTime: 1000 * 60 * 10,
  });
  const hasItems = (key: string) => !shelf || (shelf.counts[key] ?? 0) > 0;

  const isSearching = !!debouncedSearch;
  const showProducts = isSearching || !!tile;
  const {
    data,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    isLoading: isLoadingProducts,
  } = useInfiniteQuery<GroceryProduct[]>({
    queryKey: ["groceryProducts", providerId, isSearching ? debouncedSearch : "", isSearching ? "" : tile?.slug ?? "", isSearching ? "" : subSlug],
    queryFn: ({ pageParam }) =>
      fetchProducts(providerId!, isSearching ? { search: debouncedSearch } : { tile: tile?.slug, sub: subSlug || undefined }, pageParam as number),
    initialPageParam: 0,
    getNextPageParam: (lastPage, allPages) => (lastPage.length < PAGE_SIZE ? undefined : allPages.length * PAGE_SIZE),
    enabled: !!providerId && showProducts,
    staleTime: 1000 * 60 * 5,
  });
  // Some store names carry broken characters from the stock sheet ("75Ã_x0097_6").
  const products = data ? data.pages.flat().map((p) => ({ ...p, name: cleanProductName(p.name) })) : [];

  // Items added earlier may carry an old price: keep the cart on today's prices.
  useEffect(() => {
    if (products.length) setPrices(Object.fromEntries(products.map((p) => [p.id, parseFloat(p.price)])));
  }, [data]); // eslint-disable-line react-hooks/exhaustive-deps

  // Load the next page automatically when the customer scrolls near the end.
  const sentinel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = sentinel.current;
    if (!el || !hasNextPage) return;
    const obs = new IntersectionObserver((entries) => {
      if (entries[0].isIntersecting && !isFetchingNextPage) fetchNextPage();
    }, { rootMargin: "400px" });
    obs.observe(el);
    return () => obs.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage, products.length]);

  // Opening another tile or sub-category starts at the top.
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [tileSlug, subSlug]);

  // Search from a tile page opens a search box in its header. Focusing it inside the tap
  // itself makes phones show the keyboard straight away.
  const [tileSearchOpen, setTileSearchOpen] = useState(false);
  const tileSearchRef = useRef<HTMLInputElement>(null);
  const openTileSearch = () => {
    flushSync(() => setTileSearchOpen(true));
    tileSearchRef.current?.focus();
  };
  const closeTileSearch = () => {
    setTileSearchOpen(false);
    setSearchQuery("");
    setDebouncedSearch("");
  };
  useEffect(() => {
    setTileSearchOpen(false);
  }, [tileSlug]);

  // Section tabs: tapping scrolls to the section; scrolling marks the one on screen.
  const sections = GROCERY_SECTIONS
    .map((section) => ({ ...section, tiles: GROCERY_TILES.filter((t) => t.section === section.slug && hasItems(t.slug)) }))
    .filter((section) => section.tiles.length > 0);
  const tabsRef = useRef<HTMLElement>(null);
  const [activeSection, setActiveSection] = useState("");
  const [tabsStuck, setTabsStuck] = useState(false);
  // Height of the phone's status bar: the tabs stick just below it.
  const tabsInset = () => (tabsRef.current ? parseFloat(getComputedStyle(tabsRef.current).top) || 0 : 0);
  const atHome = !tile && !isSearching;
  useEffect(() => {
    if (!atHome) return;
    const update = () => {
      setTabsStuck((tabsRef.current?.getBoundingClientRect().top ?? Infinity) <= tabsInset() + 1);
      const line = (tabsRef.current?.getBoundingClientRect().bottom ?? 0) + 24;
      const passed = Array.from(document.querySelectorAll<HTMLElement>("[data-grocery-section]")).filter((el) => el.getBoundingClientRect().top <= line);
      setActiveSection(passed.length ? passed[passed.length - 1].dataset.grocerySection! : "");
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, [atHome, shelf]);
  const goToSection = (slug: string) => {
    const el = document.querySelector<HTMLElement>(`[data-grocery-section="${slug}"]`);
    if (!el) return;
    const top = window.scrollY + el.getBoundingClientRect().top - (tabsRef.current?.offsetHeight ?? 0) - tabsInset();
    window.scrollTo({ top, behavior: "smooth" });
  };

  const openTile = (slug: string, sub?: string) => {
    setSearchQuery("");
    setDebouncedSearch("");
    setLocation(`/grocery?tile=${slug}${sub ? `&sub=${sub}` : ""}`);
  };
  const pickSub = (sub: string) => setLocation(`/grocery?tile=${tileSlug}${sub ? `&sub=${sub}` : ""}`, { replace: true });

  const handleAddToCart = (product: GroceryProduct) => {
    if (isGroceryClosed) {
      toast({ title: maintenance ? "Grocery is under maintenance" : "G-Mart is closed right now", description: closedText });
      return;
    }
    const existingItem = items.find((item) => item.id === product.id);
    if (existingItem) {
      updateQuantity(product.id, 1);
    } else {
      addItem({
        id: product.id,
        name: product.name,
        price: parseFloat(product.price),
        imageUrl: product.imageUrl || undefined,
        providerId: product.providerId,
        itemType: "grocery",
      });
      toast({ title: "✅ Added to Cart!", description: `${product.name} has been added to your cart.` });
    }
  };

  const renderGrid = (cols: 2 | 3) => {
    if (isLoadingProvider || isLoadingProducts) return <ProductsLoading cols={cols} />;
    if (products.length === 0) {
      return (
        <div className="py-12 text-center">
          <Search className="h-10 w-10 text-muted-foreground mx-auto mb-3" />
          <h3 className="font-semibold">No products found</h3>
          <p className="text-sm text-muted-foreground mt-1">
            {isSearching ? "Try another word, e.g. oil, soap, तेल, साबण" : "Nothing here right now."}
          </p>
        </div>
      );
    }
    return (
      <>
        <div className={`grid gap-2 ${cols === 2 ? "grid-cols-2 md:grid-cols-3 lg:grid-cols-4" : "grid-cols-3 md:grid-cols-4 lg:grid-cols-5"}`}>
          {products.map((product) => (
            <ProductCard
              key={product.id}
              product={{
                ...product,
                weight: product.weight || undefined,
                imageUrl: product.imageUrl || undefined,
                mrp: product.mrp || undefined,
              }}
              onAddToCart={() => handleAddToCart(product)}
              quantity={items.find((item) => item.id === product.id)?.quantity || 0}
              onIncreaseQuantity={() => updateQuantity(product.id, 1)}
              onDecreaseQuantity={() => updateQuantity(product.id, -1)}
            />
          ))}
        </div>
        <div ref={sentinel} className="h-4" />
        {isFetchingNextPage && (
          <div className="flex justify-center py-4 text-sm text-muted-foreground">
            <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Loading more...
          </div>
        )}
      </>
    );
  };

  const closedBanner = isGroceryClosed && (
    <div className="mx-4 mt-3 p-3 rounded-2xl bg-amber-500/10 border-2 border-amber-500/30 flex items-center gap-3">
      <div className="w-9 h-9 rounded-xl bg-amber-500 text-white flex items-center justify-center flex-shrink-0">
        <AlertTriangle className="h-5 w-5" />
      </div>
      <div>
        <h4 className="font-bold text-amber-950 text-sm">{maintenance ? "Grocery is under maintenance" : closedForNight ? "G-Mart is closed now" : "Grocery Service Temporarily Closed"}</h4>
        <p className="text-xs text-amber-800/90">{closedText}</p>
      </div>
    </div>
  );

  const searchBox = (
    <div className="relative">
      <Search className="absolute left-4 top-1/2 -translate-y-1/2 h-6 w-6 text-[#0C831F]" strokeWidth={2.75} />
      <input
        type="text"
        inputMode="search"
        enterKeyHint="search"
        aria-label="Search for a product"
        placeholder="Type item name · वस्तूचं नाव लिहा"
        className="h-14 w-full rounded-2xl border-[2.5px] border-[#0C831F] bg-white pl-[52px] pr-11 text-[16px] font-medium text-gray-900 shadow-md outline-none placeholder:text-gray-500 focus:ring-4 focus:ring-[#0C831F]/20"
        value={searchQuery}
        onChange={(e) => setSearchQuery(e.target.value)}
      />
      {searchQuery && (
        <button
          aria-label="Clear search"
          className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-full text-gray-500 hover:bg-gray-100"
          onClick={() => setSearchQuery("")}
        >
          <X className="h-4 w-4" />
        </button>
      )}
    </div>
  );

  const itemCount = items.reduce((total, item) => total + item.quantity, 0);
  const total = getTotalPrice();
  const cartBar = items.length > 0 && (
    <div className="fixed bottom-[calc(4rem+env(safe-area-inset-bottom))] md:bottom-4 left-0 right-0 z-40 px-3 animate-slide-up-fast">
      <button
        className="max-w-3xl mx-auto w-full flex items-center justify-between rounded-2xl bg-[#0C831F] text-white px-4 py-3 shadow-lg disabled:opacity-90"
        onClick={() => {
          if (total < 50) {
            toast({
              title: "⚠️ Minimum Order ₹50",
              description: `Please add ₹${(50 - total).toFixed(2)} more to proceed.`,
              variant: "destructive",
            });
            return;
          }
          setLocation("/checkout");
        }}
      >
        <span className="flex items-center gap-2 text-left">
          <ShoppingBag className="h-5 w-5" />
          <span>
            <span className="block text-sm font-bold">{itemCount} item{itemCount === 1 ? "" : "s"} · ₹{total.toFixed(0)}</span>
            {total < 50 && <span className="block text-[11px] text-white/85">Add ₹{(50 - total).toFixed(0)} more · Min. order ₹50</span>}
          </span>
        </span>
        <span className="flex items-center text-sm font-bold">
          View cart <ChevronRight className="h-4 w-4" />
        </span>
      </button>
    </div>
  );

  // Photo credit (CC BY-SA licence of the open product databases)
  const photoCredit = (
    <p className="text-center text-[11px] text-muted-foreground px-4 py-4">
      Some product photos:{" "}
      <a href="https://world.openfoodfacts.org" target="_blank" rel="noreferrer" className="underline">Open Food Facts</a>,{" "}
      <a href="https://world.openbeautyfacts.org" target="_blank" rel="noreferrer" className="underline">Open Beauty Facts</a>,{" "}
      <a href="https://world.openproductsfacts.org" target="_blank" rel="noreferrer" className="underline">Open Products Facts</a>{" "}
      (CC BY-SA).
    </p>
  );

  // ── Tile page: sub-categories on the left, products on the right ──
  if (tile) {
    const subs = tile.subs.filter((s) => hasItems(`${tile.slug}/${s.slug}`));
    const section = GROCERY_SECTIONS.find((s) => s.slug === tile.section);
    const railItem = (slug: string, en: string, mr: string, img?: string) => {
      const active = subSlug === slug;
      return (
        <button
          key={slug || "all"}
          onClick={() => pickSub(slug)}
          className={`relative w-full flex flex-col items-center px-1 py-2.5 text-center ${active ? "bg-white" : ""}`}
        >
          {active && <span className="absolute right-0 top-2 bottom-2 w-1 rounded-l bg-[#0C831F]" />}
          <span
            className={`w-12 h-12 rounded-xl flex items-center justify-center overflow-hidden ${active ? "ring-2 ring-[#0C831F]/40" : ""}`}
            style={{ background: section?.tint ?? "#f3f4f6" }}
          >
            {img ? <img src={img} alt="" loading="lazy" className="w-10 h-10 object-contain mix-blend-multiply" /> : <ShoppingBag className="h-5 w-5 text-gray-500" />}
          </span>
          <span className={`mt-1 text-[11px] leading-tight ${active ? "font-bold text-gray-900" : "font-medium text-gray-700"}`}>{en}</span>
          <span className="text-[10px] leading-tight text-gray-400">{mr}</span>
        </button>
      );
    };
    return (
      <div className="pb-36 bg-background min-h-screen">
        <div className="sticky top-0 z-30 bg-white border-b pt-[env(safe-area-inset-top)]">
          <div className="max-w-5xl mx-auto flex items-center gap-2 px-2 py-2">
            <Button variant="ghost" size="icon" aria-label="Back" onClick={() => setLocation("/grocery")}>
              <ArrowLeft className="h-5 w-5" />
            </Button>
            {tileSearchOpen ? (
              <div className="flex-1 relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <input
                  ref={tileSearchRef}
                  type="text"
                  inputMode="search"
                  enterKeyHint="search"
                  placeholder="Search all products..."
                  className="w-full rounded-xl bg-gray-100 pl-9 pr-3 py-2.5 text-[15px] text-gray-900 outline-none focus:ring-2 focus:ring-amber-400"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
              </div>
            ) : (
              <div className="flex-1 min-w-0">
                <h1 className="font-extrabold text-[17px] leading-tight truncate">{tile.en}</h1>
                <p className="text-xs text-gray-500 leading-tight">{tile.mr}</p>
              </div>
            )}
            {tileSearchOpen ? (
              <Button variant="ghost" size="icon" aria-label="Close search" className="text-gray-700" onClick={closeTileSearch}>
                <X className="h-5 w-5" />
              </Button>
            ) : (
              <Button variant="ghost" size="icon" aria-label="Search" onClick={openTileSearch}>
                <Search className="h-5 w-5" />
              </Button>
            )}
          </div>
        </div>
        {closedBanner}
        {maintenance && <MaintenancePopup />}
        {isSearching ? (
          <div className="max-w-5xl mx-auto px-3 pt-3">
            <p className="px-1 pb-2 text-sm text-gray-500">
              Results for “<span className="font-semibold text-gray-800">{debouncedSearch}</span>”
            </p>
            {renderGrid(3)}
          </div>
        ) : (
        <div className="max-w-5xl mx-auto flex">
          <nav className="w-[84px] flex-shrink-0 bg-gray-50 border-r self-start sticky top-[57px] max-h-[calc(100vh-57px)] overflow-y-auto">
            {railItem("", "All", "सर्व", `/grocery/${tile.image}`)}
            {subs.map((s) => railItem(s.slug, s.en, s.mr, shelf?.images[`${tile.slug}/${s.slug}`]))}
          </nav>
          <main className="flex-1 min-w-0 p-2">{renderGrid(2)}</main>
        </div>
        )}
        {photoCredit}
        {cartBar}
      </div>
    );
  }

  // ── Home: yellow header with search, quick picks, and the tile sections ──
  return (
    <div className="pb-36 bg-white min-h-screen">
      <div className="bg-gradient-to-b from-[#FFE27A] to-[#FFF6D6]">
        <div className="max-w-5xl mx-auto px-4 pt-3 pb-3">
          <p className="text-[13px] font-bold text-[#5a4a00]">G-Mart · Delivery in 10 minutes</p>
          <h1 className="mt-1 leading-tight text-gray-900">
            <span className="block text-[22px] font-extrabold">What would you like to order?</span>
            <span className="block text-[15px] font-semibold text-gray-700">तुम्हाला काय हवं आहे?</span>
          </h1>
          <div className="mt-3">{searchBox}</div>
          <ShopkeeperButton providerId={providerId} closed={isGroceryClosed} />
        </div>
      </div>
      {closedBanner}
      {maintenance && <MaintenancePopup />}

      {isSearching ? (
        <div className="max-w-5xl mx-auto px-3 pt-3">
          <p className="px-1 pb-2 text-sm text-gray-500">
            Results for “<span className="font-semibold text-gray-800">{debouncedSearch}</span>”
          </p>
          {renderGrid(3)}
        </div>
      ) : (
        <div className="max-w-5xl mx-auto">
          <nav ref={tabsRef} aria-label="Shop sections" className="sticky top-[env(safe-area-inset-top,0px)] z-30 grid grid-cols-4 border-b bg-white">
            {/* White behind the phone's status bar, only while the tabs are stuck to the top. */}
            {tabsStuck && <span aria-hidden className="absolute inset-x-0 bottom-full h-[env(safe-area-inset-top,0px)] bg-white" />}
            {sections.map((section) => {
              const active = activeSection === section.slug;
              return (
                <button
                  key={section.slug}
                  onClick={() => goToSection(section.slug)}
                  aria-current={active || undefined}
                  className={`min-w-0 border-b-[3px] px-0.5 pt-2 pb-2 text-center ${active ? "border-[#0C831F] text-[#0C831F]" : "border-transparent text-gray-900"}`}
                >
                  <img src={`/grocery/${section.tabImage}`} alt="" className="mx-auto mb-1 h-[58px] w-full max-w-[96px] object-contain" />
                  <span className="block truncate text-[13px] font-bold leading-tight">{section.tabEn}</span>
                  <span className={`block truncate text-[11.5px] font-medium leading-snug ${active ? "" : "text-gray-600"}`}>{section.tabMr}</span>
                </button>
              );
            })}
          </nav>

          <section className="px-4 pt-4 pb-5">
            <h2 className="pb-3 text-[18px] font-extrabold leading-tight text-gray-900">
              Daily needs <span className="ml-1 text-[14px] font-semibold text-gray-600">रोज लागणारं</span>
            </h2>
            <div className={TILE_GRID}>
              {GROCERY_DAILY.filter((d) => hasItems(`${d.tile}/${d.sub}`)).map((d) => (
                <PictureTile key={d.en} image={d.image} tint="#F3F4F6" en={d.en} mr={d.mr} onClick={() => openTile(d.tile, d.sub)} />
              ))}
            </div>
          </section>

          {sections.map((section) => (
            <section key={section.slug} data-grocery-section={section.slug} className="border-t-8 border-gray-100 px-4 pt-4 pb-5">
              <h2 className="pb-3 leading-tight">
                <span className="block text-[18px] font-extrabold text-gray-900">{section.en}</span>
                <span className="block text-[14px] font-semibold text-gray-600">{section.mr}</span>
              </h2>
              <div className={TILE_GRID}>
                {section.tiles.map((t) => (
                  <PictureTile key={t.slug} image={t.image} tint={section.tint} en={t.en} mr={t.mr} onClick={() => openTile(t.slug)} />
                ))}
              </div>
            </section>
          ))}
        </div>
      )}

      {photoCredit}
      {cartBar}
    </div>
  );
}
