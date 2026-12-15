import { useLayoutEffect, useRef, useState } from "react";

// Lists that already did their opening swipe in this app session.
const burstDone = new Set<string>();
import { ChevronRight, ChevronLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { isLowEndDevice } from "@/lib/device";

interface HorizontalScrollListProps<T> {
    title: string;
    items: T[];
    renderItem: (item: T) => React.ReactNode;
    onSeeAll?: () => void;
    seeAllLabel?: string;
    subtitle?: string;
    isLoading?: boolean;
    autoScroll?: boolean;
    autoScrollDuration?: number;
    // Shown under the title, e.g. a Veg / Non-Veg switch.
    headerAction?: React.ReactNode;
}

export function HorizontalScrollList<T extends { id: string | number }>({
    title,
    items,
    renderItem,
    onSeeAll,
    seeAllLabel = "See All",
    subtitle,
    isLoading,
    autoScroll = false,
    autoScrollDuration = 1500,
    headerAction,
}: HorizontalScrollListProps<T>) {
    const scrollRef = useRef<HTMLDivElement>(null);

    // autoScroll = one fast "swipe" (~2s) when the app opens, then it stops
    // and the list behaves like a normal swipeable row.
    const [bursting, setBursting] = useState(false);
    const displayItems = items || [];

    useLayoutEffect(() => {
        if (!autoScroll || isLoading || !items || items.length === 0) return;
        if (burstDone.has(title)) return;
        if (typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
        if (isLowEndDevice()) return; // basic phones: no opening glide

        const container = scrollRef.current;
        if (!container) return;

        // Glide runs left → right: start a couple of cards in, then glide back to the first card.
        const max = container.scrollWidth - container.clientWidth;
        const distance = Math.min(max, 640);
        if (distance <= 0) { burstDone.add(title); return; }

        let raf = 0;
        let stopped = false;
        const stop = () => {
            if (stopped) return;
            stopped = true;
            cancelAnimationFrame(raf);
            burstDone.add(title);
            container.style.scrollBehavior = "";
            container.style.scrollSnapType = "";
            setBursting(false);
        };

        // Jump (invisibly, before paint) to the start offset.
        container.style.scrollBehavior = "auto";
        container.style.scrollSnapType = "none";
        container.scrollLeft = distance;
        setBursting(true);

        const startDelay = setTimeout(() => {
            window.dispatchEvent(new CustomEvent("list-glide-start", { detail: title }));
            const t0 = performance.now();
            const step = (now: number) => {
                const p = Math.min(1, (now - t0) / autoScrollDuration);
                const eased = 0.5 - Math.cos(Math.PI * p) / 2; // gentle start and stop
                container.scrollLeft = distance * (1 - eased);
                if (p < 1) raf = requestAnimationFrame(step);
                else stop();
            };
            raf = requestAnimationFrame(step);
        }, 350);

        // Any touch / wheel by the user stops the swipe immediately.
        container.addEventListener("touchstart", stop, { passive: true });
        container.addEventListener("wheel", stop, { passive: true });
        container.addEventListener("mousedown", stop);

        return () => {
            clearTimeout(startDelay);
            cancelAnimationFrame(raf);
            container.removeEventListener("touchstart", stop);
            container.removeEventListener("wheel", stop);
            container.removeEventListener("mousedown", stop);
        };
    }, [autoScroll, autoScrollDuration, isLoading, items, title]);

    const scroll = (direction: 'left' | 'right') => {
        if (scrollRef.current) {
            const { current } = scrollRef;
            const scrollAmount = direction === 'left' ? -current.offsetWidth / 1.5 : current.offsetWidth / 1.5;
            current.scrollBy({ left: scrollAmount, behavior: 'smooth' });
        }
    };

    if (!isLoading && (!items || items.length === 0)) return null;

    return (
        <section className="py-0.5" aria-label={title}>
            <div className="mb-1.5 flex items-center justify-between">
                <div className="min-w-0">
                    <h2 className="truncate text-sm font-extrabold tracking-tight text-slate-950 sm:text-base">{title}</h2>
                    {subtitle && <p className="truncate text-[11px] text-slate-500">{subtitle}</p>}
                    {headerAction && <div className="mt-1">{headerAction}</div>}
                </div>
                {onSeeAll && (
                    <Button variant="ghost" size="sm" onClick={onSeeAll} className="h-7 shrink-0 px-1 text-xs font-semibold text-primary hover:text-primary">
                        {seeAllLabel} <ChevronRight className="h-3.5 w-3.5 ml-0.5" />
                    </Button>
                )}
            </div>

            <div className="relative group">
                {/* Scroll Buttons (Desktop only) */}
                <button
                    onClick={() => scroll('left')}
                    className="absolute left-1 top-1/2 z-20 hidden -translate-y-1/2 rounded-full border border-border bg-card p-1.5 shadow-md opacity-0 transition-all duration-300 group-hover:opacity-100 md:block"
                    aria-label="Scroll left"
                >
                    <ChevronLeft className="h-4 w-4 text-gray-700" />
                </button>

                <div
                    ref={scrollRef}
                    className={`flex gap-2 overflow-x-auto pb-1.5 scrollbar-hide ${bursting ? 'select-none' : 'snap-x snap-mandatory'}`}
                    style={{ scrollBehavior: bursting ? 'auto' : 'smooth' }}
                >
                    {isLoading ? (
                        Array(5).fill(0).map((_, i) => (
                            <div key={i} className="h-36 w-[150px] shrink-0 animate-pulse rounded-xl bg-muted snap-start sm:w-[170px]" />
                        ))
                    ) : (
                        displayItems.map((item, idx) => (
                            <div key={`${item.id}-${idx}`} className="w-[150px] shrink-0 snap-start sm:w-[170px]">
                                {renderItem(item)}
                            </div>
                        ))
                    )}
                </div>

                <button
                    onClick={() => scroll('right')}
                    className="absolute right-1 top-1/2 z-20 hidden -translate-y-1/2 rounded-full border border-border bg-card p-1.5 shadow-md opacity-0 transition-all duration-300 group-hover:opacity-100 md:block"
                    aria-label="Scroll right"
                >
                    <ChevronRight className="h-4 w-4 text-gray-700" />
                </button>
            </div>
        </section>
    );
}
