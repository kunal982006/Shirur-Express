import { useState, type ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { Crown, LogOut, Menu, MoreHorizontal, ReceiptText, Signal } from "lucide-react";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";

// ─── Admin layout ───────────────────────────────────────────────────
// Desktop: a fixed sidebar with the sections in groups.
// Phone: a top bar, a bottom bar for the busiest sections, and a drawer with every section.

export interface AdminNavItem {
    id: string;
    label: string;
    icon: LucideIcon;
    /** A live count shown next to the section, such as orders still in progress. Hidden when 0. */
    badge?: number;
}

export interface AdminNavGroup {
    label: string;
    items: AdminNavItem[];
}

interface AdminShellProps {
    groups: AdminNavGroup[];
    activeId: string;
    onSelect: (id: string) => void;
    title: string;
    description?: string;
    roleLabel: string;
    /** Sections shown in the phone's bottom bar (the rest are under "More"). */
    bottomNavIds?: string[];
    onPrintBill: () => void;
    onLogout: () => void;
    children: ReactNode;
}

function CountBadge({ value, active }: { value?: number; active?: boolean }) {
    if (!value) return null;
    return (
        <span
            className={`ml-auto min-w-[1.25rem] h-5 px-1.5 rounded-full text-[11px] font-semibold flex items-center justify-center tabular-nums ${
                active ? "bg-white/20 text-white" : "bg-amber-500/20 text-amber-300"
            }`}
        >
            {value > 99 ? "99+" : value}
        </span>
    );
}

function NavList({ groups, activeId, onSelect }: { groups: AdminNavGroup[]; activeId: string; onSelect: (id: string) => void }) {
    return (
        <nav className="space-y-5" aria-label="Admin sections">
            {groups.map((group) => (
                <div key={group.label}>
                    {groups.length > 1 && (
                        <p className="px-3 mb-1.5 text-[10px] font-semibold uppercase tracking-widest text-gray-500">{group.label}</p>
                    )}
                    <ul className="space-y-0.5">
                        {group.items.map((item) => {
                            const active = item.id === activeId;
                            return (
                                <li key={item.id}>
                                    <button
                                        type="button"
                                        onClick={() => onSelect(item.id)}
                                        aria-current={active ? "page" : undefined}
                                        className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                                            active
                                                ? "bg-blue-600 text-white shadow-sm shadow-blue-900/40"
                                                : "text-gray-400 hover:text-white hover:bg-white/5"
                                        }`}
                                    >
                                        <item.icon className={`h-4 w-4 shrink-0 ${active ? "text-white" : "text-gray-500"}`} />
                                        <span className="truncate">{item.label}</span>
                                        <CountBadge value={item.badge} active={active} />
                                    </button>
                                </li>
                            );
                        })}
                    </ul>
                </div>
            ))}
        </nav>
    );
}

function Brand({ roleLabel }: { roleLabel: string }) {
    return (
        <div className="flex min-w-0 items-center gap-3">
            <div className="w-9 h-9 shrink-0 rounded-lg bg-gradient-to-br from-blue-500 to-purple-600 flex items-center justify-center">
                <Crown className="h-5 w-5 text-white" />
            </div>
            <div className="min-w-0">
                <p className="truncate text-base font-bold tracking-tight">Shirur Express</p>
                <p className="truncate text-[10px] text-gray-500 uppercase tracking-widest">{roleLabel}</p>
            </div>
        </div>
    );
}

export function AdminShell({
    groups,
    activeId,
    onSelect,
    title,
    description,
    roleLabel,
    bottomNavIds = [],
    onPrintBill,
    onLogout,
    children,
}: AdminShellProps) {
    const [drawerOpen, setDrawerOpen] = useState(false);
    const allItems = groups.flatMap((g) => g.items);
    const hasManySections = allItems.length > 1;
    const bottomItems = bottomNavIds
        .map((id) => allItems.find((i) => i.id === id))
        .filter((i): i is AdminNavItem => !!i);
    const showBottomBar = hasManySections && bottomItems.length > 0;
    const activeInBottomBar = bottomItems.some((i) => i.id === activeId);

    const select = (id: string) => {
        setDrawerOpen(false);
        onSelect(id);
    };

    return (
        <div className="min-h-screen bg-[#0a0e1a] text-white lg:flex">
            {/* ─── Desktop sidebar ─────────────────────────────── */}
            <aside className="hidden lg:flex lg:flex-col w-64 shrink-0 h-screen sticky top-0 border-r border-white/5 bg-[#0d1220]">
                <div className="px-5 py-4 border-b border-white/5">
                    <Brand roleLabel={roleLabel} />
                </div>
                <div className="flex-1 overflow-y-auto px-3 py-4">
                    <NavList groups={groups} activeId={activeId} onSelect={select} />
                </div>
                <div className="px-3 py-3 border-t border-white/5 space-y-1">
                    <button
                        type="button"
                        onClick={onPrintBill}
                        className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium text-blue-300 hover:text-white hover:bg-blue-500/10 transition-colors"
                    >
                        <ReceiptText className="h-4 w-4" /> Print Bill
                    </button>
                    <button
                        type="button"
                        onClick={onLogout}
                        className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium text-gray-400 hover:text-white hover:bg-white/5 transition-colors"
                    >
                        <LogOut className="h-4 w-4" /> Logout
                    </button>
                </div>
            </aside>

            <div className="flex-1 min-w-0">
                {/* ─── Top bar (below the iPhone status bar / notch) ─── */}
                <header className="sticky top-0 z-40 bg-[#0d1220]/90 backdrop-blur-xl border-b border-white/5 pt-[env(safe-area-inset-top)]">
                    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3 flex items-center gap-3">
                        {hasManySections && (
                            <button
                                type="button"
                                onClick={() => setDrawerOpen(true)}
                                className="lg:hidden -ml-1 p-2 rounded-lg text-gray-300 hover:text-white hover:bg-white/5"
                                aria-label="Open sections menu"
                            >
                                <Menu className="h-5 w-5" />
                            </button>
                        )}
                        {!hasManySections && (
                            <div className="lg:hidden">
                                <Brand roleLabel={roleLabel} />
                            </div>
                        )}
                        <div className={`min-w-0 flex-1 ${!hasManySections ? "hidden lg:block" : ""}`}>
                            <h1 className="truncate text-lg sm:text-xl font-bold tracking-tight">{title}</h1>
                            {description && <p className="hidden sm:block truncate text-xs text-gray-500">{description}</p>}
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                            <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/20" title="Updates live">
                                <Signal className="h-3 w-3 text-emerald-400" />
                                <span className="hidden sm:inline text-xs text-emerald-400 font-medium">Live</span>
                            </div>
                            <button
                                type="button"
                                onClick={onPrintBill}
                                className="lg:hidden flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-blue-500/10 border border-blue-500/20 text-blue-300 hover:text-white text-sm"
                            >
                                <ReceiptText className="h-4 w-4" />
                                <span className="hidden sm:inline">Print Bill</span>
                            </button>
                            {!hasManySections && (
                                <button
                                    type="button"
                                    onClick={onLogout}
                                    className="lg:hidden p-2 rounded-lg text-gray-400 hover:text-white hover:bg-white/5"
                                    aria-label="Logout"
                                >
                                    <LogOut className="h-4 w-4" />
                                </button>
                            )}
                        </div>
                    </div>
                </header>

                <main className={`max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6 ${showBottomBar ? "pb-[calc(6rem+env(safe-area-inset-bottom))] lg:pb-8" : ""}`}>
                    {children}
                </main>
            </div>

            {/* ─── Phone bottom bar ────────────────────────────── */}
            {showBottomBar && (
                <nav
                    className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-[#0d1220]/95 backdrop-blur-xl border-t border-white/10 pb-[env(safe-area-inset-bottom)]"
                    aria-label="Main sections"
                >
                    <div className="grid" style={{ gridTemplateColumns: `repeat(${bottomItems.length + 1}, minmax(0, 1fr))` }}>
                        {bottomItems.map((item) => {
                            const active = item.id === activeId;
                            return (
                                <button
                                    key={item.id}
                                    type="button"
                                    onClick={() => select(item.id)}
                                    aria-current={active ? "page" : undefined}
                                    className={`relative flex flex-col items-center gap-0.5 py-2 text-[11px] font-medium ${active ? "text-blue-400" : "text-gray-500"}`}
                                >
                                    <span className="relative">
                                        <item.icon className="h-5 w-5" />
                                        {!!item.badge && (
                                            <span className="absolute -top-1.5 -right-2.5 min-w-[1.1rem] h-[1.1rem] px-1 rounded-full bg-amber-500 text-[10px] font-bold text-black flex items-center justify-center tabular-nums">
                                                {item.badge > 99 ? "99+" : item.badge}
                                            </span>
                                        )}
                                    </span>
                                    <span className="truncate max-w-full px-1">{item.label}</span>
                                </button>
                            );
                        })}
                        <button
                            type="button"
                            onClick={() => setDrawerOpen(true)}
                            className={`flex flex-col items-center gap-0.5 py-2 text-[11px] font-medium ${!activeInBottomBar ? "text-blue-400" : "text-gray-500"}`}
                        >
                            <MoreHorizontal className="h-5 w-5" />
                            <span>More</span>
                        </button>
                    </div>
                </nav>
            )}

            {/* ─── Phone drawer with every section ─────────────── */}
            {hasManySections && (
                <Sheet open={drawerOpen} onOpenChange={setDrawerOpen}>
                    <SheetContent
                        side="left"
                        className="w-[85%] max-w-xs p-0 bg-[#0d1220] border-white/10 text-white flex flex-col pt-[env(safe-area-inset-top)] [&>button]:text-gray-400"
                    >
                        <SheetHeader className="px-5 py-4 border-b border-white/5 text-left">
                            <SheetTitle className="sr-only">Admin sections</SheetTitle>
                            <SheetDescription className="sr-only">Pick a section of the admin console</SheetDescription>
                            <Brand roleLabel={roleLabel} />
                        </SheetHeader>
                        <div className="flex-1 overflow-y-auto px-3 py-4">
                            <NavList groups={groups} activeId={activeId} onSelect={select} />
                        </div>
                        <div className="px-3 py-3 border-t border-white/5 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
                            <button
                                type="button"
                                onClick={() => { setDrawerOpen(false); onLogout(); }}
                                className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium text-gray-400 hover:text-white hover:bg-white/5"
                            >
                                <LogOut className="h-4 w-4" /> Logout
                            </button>
                        </div>
                    </SheetContent>
                </Sheet>
            )}
        </div>
    );
}
