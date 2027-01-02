import { useState, useEffect } from "react";
import { COMBO_OFFERS } from "@shared/offers";
import { isCallRequest } from "@shared/call-request";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import api from "@/lib/api";
import { useAuth } from "@/hooks/use-auth";
import { useLocation } from "wouter";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/hooks/use-toast";
import {
    Users,
    ShoppingCart,
    IndianRupee,
    CalendarCheck,
    Store,
    Loader2,
    ShieldCheck,
    Send,
    Bell,
    ShoppingBasket,
    Sandwich,
    UtensilsCrossed,
    Wrench,
    Zap,
    Scissors,
    Package,
    Search,
    AlertCircle,
    Activity,
    BarChart3,
    CheckCircle,
    Clock,
    Truck,
    ReceiptText,
    Smartphone,
    ChevronRight,
    ChevronDown,
    ChevronUp,
    Star,
    Home,
    Utensils,
    Trash2,
    Image as ImageIcon,
    XCircle,
    Power,
    Phone,
    MapPin,
    ExternalLink,
    Navigation,
    Megaphone,
    ArrowUpDown,
    GripVertical,
    UserPlus,
    Eye,
    EyeOff,
    Bike,
    Wallet,
    QrCode,
    TicketPercent,
} from "lucide-react";

import { AdminPromotions } from "@/components/admin-promotions";
import { PrintOrderBillButton } from "@/components/print-order-bill-button";
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
    AlertDialogTrigger,
} from "@/components/ui/alert-dialog";

import AdminStreetFood from "@/components/admin/admin-street-food";
import AdminProperties from "@/components/admin/admin-properties";
import AdminPhoneListings from "@/components/admin/admin-phone-listings";
import AdminUserAnalytics from "@/components/admin/admin-user-analytics";
import AdminRestaurantPricing from "@/components/admin/admin-restaurant-pricing";
import AdminRiderSettlements from "@/components/admin/admin-rider-settlements";
import AdminQrAgents from "@/components/admin/admin-qr-agents";
import AdminTechnicianForms from "@/components/admin/admin-technician-forms";
import { BookingBill } from "@/components/admin/booking-bill";
import { BookingBillDialog, SendBillOnWhatsApp, isBillPaid } from "@/components/BookingBillDialog";
import { AdminManager } from "@/components/admin/admin-manager";
import AdminCoupons from "@/components/admin/admin-coupons";
import AdminGroceryCatalog from "@/components/admin/admin-grocery-catalog";
import { ProviderLocationDialog } from "@/components/admin/ProviderLocationDialog";
import { AdminShell, type AdminNavGroup } from "@/components/admin/admin-shell";
import { ProviderPhoneDialog } from "@/components/admin/ProviderPhoneDialog";
import { deliveryMapsUrl, displayDeliveryAddress } from "@shared/delivery-address";
import { DELIVERY_FEE } from "@shared/coupons";
import { GROCERY_ACTION_LABEL, groceryStaffLabel } from "@shared/grocery-status";

// ─── Types ──────────────────────────────────────────────────────────

interface Stats {
    totalUsers: number;
    totalProviders: number;
    ordersToday: number;
    bookingsToday: number;
    totalOrders: number;
    totalBookings: number;
    revenueToday: string;
}

interface Order {
    id: string;
    userId: string;
    orderType: "grocery" | "street_food" | "restaurant";
    status: string | null;
    amount: string | null;
    deliveryAddress: string;
    createdAt: string | null;
    user?: { username: string; phone: string | null };
    provider?: { businessName: string; phone?: string | null };
    // acceptedAt is empty while the assigned partner hasn't tapped Accept yet.
    rider?: { id: string; username: string; phone: string | null; acceptedAt?: string | null } | null;
    // restaurantPrice: what we pay the restaurant per piece (menu card price); null = not entered yet.
    items?: Array<{ name: string; quantity: number; price: number; imageUrl?: string; restaurantPrice?: number | null }>;
    settlement?: { restaurantBill: number; missingPrices: number };
    paymentMethod?: string | null;
    paidOnline?: boolean;
    deliveryMode?: string | null;
    scheduledDeliveryTime?: string | null;
    couponCode?: string | null;
    discountAmount?: string | null;
    coinsRedeemed?: number | null; // Express Coins spent on free delivery
    gstAmount?: string | null; // GST in the total (only shops that charge GST)
}

/** The assigned delivery partner's progress on an order, for the admin's order list. */
function riderAcceptanceBadge(o: Order): { label: string; className: string } {
    const status = o.status || "";
    if (status === "delivered" || status === "completed") return { label: "Delivered", className: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30" };
    if (status === "out_for_delivery") return { label: "Picked up, on the way", className: "bg-sky-500/20 text-sky-300 border-sky-500/30" };
    if (status === "arrived_at_pickup") return { label: "At the shop", className: "bg-sky-500/20 text-sky-300 border-sky-500/30" };
    if (o.rider?.acceptedAt) {
        const at = new Date(o.rider.acceptedAt).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });
        return { label: `Accepted ${at}`, className: "bg-green-500/15 text-green-300 border-green-500/30" };
    }
    return { label: "⏳ Not accepted yet", className: "bg-amber-500/15 text-amber-300 border-amber-500/40" };
}

interface Booking {
    id: string;
    userId: string;
    serviceType: string;
    status: string | null;
    userAddress: string;
    userPhone: string;
    estimatedCost: string | null;
    createdAt: string | null;
    notes?: string | null;
    preferredTimeSlots?: string[] | null;
    paymentMethod?: string | null;
    user?: { username: string; phone: string | null };
    provider?: { businessName: string; address: string };
    serviceOffering?: { name: string | null; price: string; imageUrl?: string | null } | null;
    problem?: { name: string } | null;
    invoice?: { id: string; totalAmount: string; serviceCharge: string; sparePartsTotal: string | null; sparePartsDetails: { part: string; cost: number }[] | null; paymentStatus: string | null } | null;
}

interface Provider {
    id: string;
    userId: string;
    businessName: string;
    categoryName: string;
    address: string;
    rating: string | null;
    reviewCount: number | null;
    isVerified: boolean | null;
    isAvailable: boolean | null;
    isPopular?: boolean | null;
    profileImageUrl?: string | null;
    createdAt: string | null;
}

interface AppUser {
    id: string;
    username: string;
    email: string;
    phone: string | null;
    role: string | null;
    createdAt: string | null;
    businessName?: string | null;
}

// ─── Helpers ────────────────────────────────────────────────────────

function timeAgo(dateStr: string | null): string {
    if (!dateStr) return "—";
    const d = new Date(dateStr);
    const now = new Date();
    const diffMs = now.getTime() - d.getTime();
    const diffMin = Math.floor(diffMs / 60000);
    if (diffMin < 1) return "Just now";
    if (diffMin < 60) return `${diffMin}m ago`;
    const diffHr = Math.floor(diffMin / 60);
    if (diffHr < 24) return `${diffHr}h ago`;
    const diffDays = Math.floor(diffHr / 24);
    if (diffDays < 30) return `${diffDays}d ago`;
    return d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

function statusColor(s: string | null): string {
    const status = s || "pending";
    const map: Record<string, string> = {
        pending: "bg-amber-500/15 text-amber-400 border-amber-500/30",
        paid: "bg-emerald-500/15 text-emerald-400 border-emerald-500/30",
        confirmed: "bg-blue-500/15 text-blue-400 border-blue-500/30",
        accepted: "bg-blue-500/15 text-blue-400 border-blue-500/30",
        preparing: "bg-violet-500/15 text-violet-400 border-violet-500/30",
        ready_for_pickup: "bg-cyan-500/15 text-cyan-400 border-cyan-500/30",
        out_for_delivery: "bg-indigo-500/15 text-indigo-400 border-indigo-500/30",
        delivered: "bg-emerald-500/15 text-emerald-400 border-emerald-500/30",
        completed: "bg-emerald-500/15 text-emerald-400 border-emerald-500/30",
        cancelled: "bg-red-500/15 text-red-400 border-red-500/30",
        declined: "bg-red-500/15 text-red-400 border-red-500/30",
        in_progress: "bg-blue-500/15 text-blue-400 border-blue-500/30",
        awaiting_otp: "bg-amber-500/15 text-amber-400 border-amber-500/30",
    };
    return map[status] || "bg-gray-500/15 text-gray-400 border-gray-500/30";
}

// ─── Sections ───────────────────────────────────────────────────────

const ADMIN_TAB_IDS = [
    "overview", "analytics", "orders", "bookings", "providers", "users", "broadcast", "featured",
    "street_food", "promotions", "display_order", "properties", "phone_listings", "restaurant_pricing",
    "rider_settlements", "coupons", "qr_people", "technician_forms", "manager",
] as const;
type AdminTab = typeof ADMIN_TAB_IDS[number];

function isAdminTab(id: string): id is AdminTab {
    return (ADMIN_TAB_IDS as readonly string[]).includes(id);
}

/** Title and one line of help shown at the top of each section. */
const SECTION_META: Record<AdminTab, { title: string; description: string }> = {
    overview: { title: "Overview", description: "Today at a glance: services switch, orders and activity" },
    analytics: { title: "User Analytics", description: "How customers use the app" },
    orders: { title: "Orders", description: "Grocery, street food and restaurant orders, newest first" },
    bookings: { title: "Bookings", description: "Electrician, plumber, beauty and other service bookings" },
    providers: { title: "Providers", description: "Shops, restaurants and service partners" },
    users: { title: "Users", description: "Everyone with an account" },
    broadcast: { title: "Broadcast", description: "Send a push notification" },
    featured: { title: "Featured", description: "Pick the items customers see first" },
    street_food: { title: "Street Food", description: "Street food vendors and their menus" },
    promotions: { title: "Promotions", description: "Banners and offers in the app" },
    display_order: { title: "Display Order", description: "The order shops appear in each category" },
    properties: { title: "Properties", description: "No-brokerage house rental listings" },
    phone_listings: { title: "Phone Listings", description: "Phones listed for sale" },
    restaurant_pricing: { title: "Restaurant Pricing", description: "Menu card prices and what customers pay" },
    rider_settlements: { title: "Rider Settlements", description: "What each delivery partner collected and is owed" },
    coupons: { title: "Coupons", description: "Discount codes" },
    qr_people: { title: "QR People", description: "Agents who sign customers up with a QR code" },
    manager: { title: "Manager", description: "Manager login, today's work and removed vendors" },
    technician_forms: { title: "Technician Forms", description: "Technicians, electricians and plumbers who want to join" },
};

// ─── Order status buckets ───────────────────────────────────────────

const DONE_STATUSES = ["delivered", "completed"];
const CANCELLED_STATUSES = ["cancelled", "declined"];
const WAITING_STATUSES = ["pending", "paid", "confirmed", "awaiting_otp"];
const PREPARING_STATUSES = ["accepted", "preparing", "ready_for_pickup", "arrived_at_pickup"];

type OrderFilter = "all" | "active" | "waiting" | "preparing" | "on_the_way" | "no_rider" | "done" | "cancelled";

function isActiveOrder(o: { status: string | null }): boolean {
    const st = o.status || "pending";
    return !DONE_STATUSES.includes(st) && !CANCELLED_STATUSES.includes(st);
}

function orderMatchesFilter(o: { status: string | null; rider?: unknown }, f: OrderFilter): boolean {
    const st = o.status || "pending";
    switch (f) {
        case "all": return true;
        case "active": return isActiveOrder(o);
        case "waiting": return WAITING_STATUSES.includes(st);
        case "preparing": return PREPARING_STATUSES.includes(st);
        case "on_the_way": return st === "out_for_delivery";
        case "no_rider": return isActiveOrder(o) && !o.rider;
        case "done": return DONE_STATUSES.includes(st);
        case "cancelled": return CANCELLED_STATUSES.includes(st);
    }
}

// ─── Stat Card ──────────────────────────────────────────────────────

function StatCard({ icon: Icon, tone, value, label, sub, onClick }: {
    icon: typeof Users;
    tone: "blue" | "orange" | "emerald" | "purple";
    value: string | number;
    label: string;
    sub?: string;
    onClick?: () => void;
}) {
    const tones = {
        blue: "bg-blue-500/15 text-blue-400",
        orange: "bg-orange-500/15 text-orange-400",
        emerald: "bg-emerald-500/15 text-emerald-400",
        purple: "bg-purple-500/15 text-purple-400",
    } as const;
    const body = (
        <>
            <div className={`w-10 h-10 rounded-xl flex items-center justify-center mb-3 ${tones[tone]}`}>
                <Icon className="h-5 w-5" />
            </div>
            <p className="text-2xl font-bold tabular-nums">{value}</p>
            <p className="text-xs text-gray-400 mt-0.5">{label}</p>
            {sub && <p className="text-[11px] text-gray-600 mt-0.5">{sub}</p>}
        </>
    );
    const cls = "rounded-2xl bg-[#111827] border border-white/5 p-5 text-left";
    return onClick
        ? <button type="button" onClick={onClick} className={`${cls} hover:border-white/15 transition-colors`}>{body}</button>
        : <div className={cls}>{body}</div>;
}

// ─── Donut Chart ────────────────────────────────────────────────────

function DonutChart({ segments, size = 120 }: {
    segments: { value: number; color: string; label: string }[];
    size?: number;
}) {
    const total = segments.reduce((a, s) => a + s.value, 0) || 1;
    const radius = 42;
    const circumference = 2 * Math.PI * radius;
    let accumulatedOffset = 0;

    return (
        <div className="relative" style={{ width: size, height: size }}>
            <svg viewBox="0 0 100 100" className="transform -rotate-90">
                <circle cx="50" cy="50" r={radius} fill="none" stroke="rgba(255,255,255,0.05)" strokeWidth="12" />
                {segments.map((seg, i) => {
                    const pct = seg.value / total;
                    const dashLen = pct * circumference;
                    const gap = circumference - dashLen;
                    const offset = accumulatedOffset;
                    accumulatedOffset += dashLen;
                    return (
                        <circle
                            key={i}
                            cx="50" cy="50" r={radius}
                            fill="none"
                            stroke={seg.color}
                            strokeWidth="12"
                            strokeDasharray={`${dashLen} ${gap}`}
                            strokeDashoffset={-offset}
                            strokeLinecap="round"
                            className="transition-all duration-700"
                        />
                    );
                })}
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-xl font-bold text-white">{total}</span>
                <span className="text-[10px] text-gray-400 uppercase tracking-wider">Total</span>
            </div>
        </div>
    );
}

// ─── Main Component ─────────────────────────────────────────────────

export default function AdminDashboard() {
    const { user, isLoading: authLoading, logout } = useAuth();
    const [, setLocation] = useLocation();
    const { toast } = useToast();
    const queryClient = useQueryClient(); // ADDED
    const [activeTab, setActiveTab] = useState<AdminTab>(() => {
        if (user?.username === "streetfood_admin") return "street_food";
        // Reopen the section in the address (e.g. /admin#orders), so a refresh stays put.
        const fromHash = typeof window !== "undefined" ? window.location.hash.slice(1) : "";
        return isAdminTab(fromHash) ? fromHash : "overview";
    });
    const [orderFilter, setOrderFilter] = useState<OrderFilter>("all");

    // Display Order Tab State
    const [displayOrderCategory, setDisplayOrderCategory] = useState("restaurants");
    const [displayOrderProviders, setDisplayOrderProviders] = useState<any[]>([]);
    const [displayOrderDirty, setDisplayOrderDirty] = useState(false);
    const [searchQuery, setSearchQuery] = useState("");

    // Featured Tab State
    const [featuredType, setFeaturedType] = useState<"restaurant" | "cake" | "street_food_vendor">("restaurant");
    const [featuredSearch, setFeaturedSearch] = useState("");
    const [broadcastAudience, setBroadcastAudience] = useState("everyone");
    const [broadcastTitle, setBroadcastTitle] = useState("");
    const [broadcastMessage, setBroadcastMessage] = useState("");
    const [broadcastOpens, setBroadcastOpens] = useState("/");
    const [broadcastImage, setBroadcastImage] = useState<string | null>(null); // big picture in the notification
    // A dish / service share link pasted by the admin: tapping the notification opens its Add-to-cart popup.
    const [broadcastLink, setBroadcastLink] = useState("");
    const broadcastLinkPath = (() => {
        const raw = broadcastLink.trim();
        if (!raw) return null;
        try {
            const u = new URL(raw, "https://shirur-express.onrender.com");
            if (u.hostname !== "shirur-express.onrender.com") return null;
            return u.pathname + u.search;
        } catch { return null; }
    })();
    const [expandedOrderId, setExpandedOrderId] = useState<string | null>(null);

    // Create Provider Form State
    const [showCreateProvider, setShowCreateProvider] = useState(false);
    const [cpPhone, setCpPhone] = useState("");
    const [cpEmail, setCpEmail] = useState("");
    const [cpPassword, setCpPassword] = useState("");
    const [cpBusinessName, setCpBusinessName] = useState("");
    const [cpCategoryId, setCpCategoryId] = useState("");
    const [cpAddress, setCpAddress] = useState("");
    const [cpShowPassword, setCpShowPassword] = useState(false);

    // Job Assignment State
    const [assignBookingId, setAssignBookingId] = useState<string | null>(null);
    const [assignServiceType, setAssignServiceType] = useState<string>("");

    // Rider Assignment State (order whose rider is being picked)
    const [assignRiderOrder, setAssignRiderOrder] = useState<Order | null>(null);

    // Auth guard
    useEffect(() => {
        if (user && user.role !== 'admin') {
            setLocation("/");
        } else if (!user && !authLoading) {
            // Session ended (e.g. logged out elsewhere): sign in again.
            setLocation("/login?mode=login");
        }
    }, [user, authLoading, setLocation]);

    // Force Dark Mode for Admin Panel
    useEffect(() => {
        document.documentElement.classList.add('dark');
        return () => {
            document.documentElement.classList.remove('dark');
        };
    }, []);

    // --- FCM TOKEN SYNC FROM ANDROID APP ---
    useEffect(() => {
        const syncFcmToken = async () => {
            if (typeof window !== 'undefined' && (window as any).AndroidApp) {
                try {
                    const token = (window as any).AndroidApp.getFcmToken();
                    if (token && token.length > 0) {
                        console.log('[FCM Admin] Token from Android:', token.substring(0, 20) + '...');
                        await api.post('/users/fcm-token', { token });
                    }
                } catch (error) {
                    console.error('[FCM Admin] Error syncing token:', error);
                }
            }
        };

        if (user?.id) {
            syncFcmToken();
        }
    }, [user?.id]);
    // --- FCM TOKEN SYNC END ---

    // Queries
    const { data: stats, isLoading: statsLoading } = useQuery<Stats>({
        queryKey: ["/api/admin/stats"],
        queryFn: () => api.get("/admin/stats").then(r => r.data),
        refetchInterval: 20000,
        refetchOnWindowFocus: true,
    });

    const { data: orders } = useQuery<Order[]>({
        queryKey: ["/api/admin/orders"],
        queryFn: () => api.get("/admin/orders").then(r => r.data),
        // Backup for the live stream: new orders show up within 20s even if it drops.
        refetchInterval: 20000,
        refetchOnWindowFocus: true,
        refetchOnReconnect: true,
    });

    // Toast when a delivery partner accepts or turns down an order (their phone pushes too).
    useEffect(() => {
        const onRiderResponse = (e: Event) => {
            const { orderId, accepted } = (e as CustomEvent).detail || {};
            if (!orderId) return;
            const order = queryClient.getQueryData<Order[]>(["/api/admin/orders"])?.find(o => o.id === orderId);
            const who = order?.rider?.username || "The delivery partner";
            const shop = order?.provider?.businessName ? ` from ${order.provider.businessName}` : "";
            toast(accepted
                ? { title: `✅ ${who} accepted the order`, description: `Order #${String(orderId).slice(0, 10)}${shop}.` }
                : { title: `❌ ${who} can't take the order`, description: `Order #${String(orderId).slice(0, 10)}${shop} needs another rider.`, variant: "destructive" });
        };
        window.addEventListener("shirur:rider-response", onRiderResponse);
        return () => window.removeEventListener("shirur:rider-response", onRiderResponse);
    }, [queryClient, toast]);

    const { data: allBookings } = useQuery<Booking[]>({
        queryKey: ["/api/admin/bookings"],
        queryFn: () => api.get("/admin/bookings").then(r => r.data),
        // Backup for the live stream: new bookings show up within 20s even if it drops.
        refetchInterval: 20000,
        refetchOnWindowFocus: true,
        refetchOnReconnect: true,
    });

    const { data: providers } = useQuery<Provider[]>({
        queryKey: ["/api/admin/providers"],
        queryFn: () => api.get("/admin/providers").then(r => r.data),
    });

    const { data: allUsers } = useQuery<AppUser[]>({
        queryKey: ["/api/admin/users"],
        queryFn: () => api.get("/admin/users").then(r => r.data),
        // The full user list is large: load it only when the Users tab is opened.
        enabled: activeTab === "users",
    });

    // Service categories for provider creation
    const { data: serviceCategories } = useQuery<any[]>({
        queryKey: ["/api/service-categories"],
        queryFn: () => api.get("/service-categories").then(r => r.data),
    });

    const deleteUserMutation = useMutation({
        mutationFn: async (userId: string) => {
            const res = await api.delete(`/admin/users/${userId}`);
            return res.data;
        },
        onSuccess: () => {
            toast({ title: "Success", description: "User/Provider deleted successfully." });
            queryClient.invalidateQueries({ queryKey: ["/api/admin/users"] });
            queryClient.invalidateQueries({ queryKey: ["/api/admin/providers"] });
        },
        onError: (error: any) => {
            toast({
                title: "Error",
                description: error.response?.data?.message || "Failed to delete user.",
                variant: "destructive"
            });
        }
    });

    const cancelOrderMutation = useMutation({
        mutationFn: async ({ type, id }: { type: string; id: string }) => {
            const res = await api.patch(`/admin/orders/${type}/${id}/cancel`);
            return res.data;
        },
        onSuccess: () => {
            toast({ title: "✅ Order Cancelled", description: "The order has been cancelled." });
            queryClient.invalidateQueries({ queryKey: ["/api/admin/orders"] });
            queryClient.invalidateQueries({ queryKey: ["/api/admin/stats"] });
            setExpandedOrderId(null);
        },
        onError: (error: any) => {
            toast({
                title: "Error",
                description: error.response?.data?.message || "Failed to cancel order.",
                variant: "destructive",
            });
        },
    });

    const updateOrderStatusMutation = useMutation({
        mutationFn: async ({ type, id, status }: { type: string; id: string; status: string }) => {
            const res = await api.patch(`/admin/orders/${type}/${id}/status`, { status });
            return res.data;
        },
        onSuccess: (data: any) => {
            const newStatus = data?.order?.status || 'updated';
            toast({ title: "✅ Status Updated", description: `Order status changed to "${newStatus.replace(/_/g, ' ')}".` });
            queryClient.invalidateQueries({ queryKey: ["/api/admin/orders"] });
            queryClient.invalidateQueries({ queryKey: ["/api/admin/stats"] });
        },
        onError: (error: any) => {
            toast({
                title: "Error",
                description: error.response?.data?.message || "Failed to update order status.",
                variant: "destructive",
            });
        },
    });

    const markAllDeliveredMutation = useMutation({
        mutationFn: async () => {
            const res = await api.post('/admin/orders/mark-all-delivered');
            return res.data;
        },
        onSuccess: (data: any) => {
            toast({
                title: "✅ All Orders Delivered",
                description: `${data.counts?.total || 0} orders marked as delivered (Grocery: ${data.counts?.grocery || 0}, Street Food: ${data.counts?.streetFood || 0}, Restaurant: ${data.counts?.restaurant || 0})`,
            });
            queryClient.invalidateQueries({ queryKey: ["/api/admin/orders"] });
            queryClient.invalidateQueries({ queryKey: ["/api/admin/stats"] });
        },
        onError: (error: any) => {
            toast({
                title: "Error",
                description: error.response?.data?.message || "Failed to mark orders as delivered.",
                variant: "destructive",
            });
        },
    });

    const cancelBookingMutation = useMutation({
        mutationFn: async (bookingId: string) => {
            const res = await api.patch(`/admin/bookings/${bookingId}/cancel`);
            return res.data;
        },
        onSuccess: () => {
            toast({ title: "✅ Booking Cancelled", description: "The booking has been cancelled." });
            queryClient.invalidateQueries({ queryKey: ["/api/admin/bookings"] });
            queryClient.invalidateQueries({ queryKey: ["/api/admin/stats"] });
        },
        onError: (error: any) => {
            toast({
                title: "Error",
                description: error.response?.data?.message || "Failed to cancel booking.",
                variant: "destructive",
            });
        },
    });

    // --- ADMIN CONFIRM PAYMENT: Confirm QR code payment ---
    const confirmPaymentMutation = useMutation({
        mutationFn: async (invoiceId: string) => {
            const res = await api.post(`/admin/invoices/${invoiceId}/confirm-payment`);
            return res.data;
        },
        onSuccess: () => {
            toast({ title: "✅ Payment Confirmed", description: "The bill is now marked as paid." });
            queryClient.invalidateQueries({ queryKey: ["/api/admin/bookings"] });
            queryClient.invalidateQueries({ queryKey: ["/api/admin/stats"] });
        },
        onError: (error: any) => {
            toast({
                title: "Error",
                description: error.response?.data?.message || "Failed to confirm payment.",
                variant: "destructive",
            });
        },
    });

    const [billBookingId, setBillBookingId] = useState<string | null>(null);
    const updateBookingStatusMutation = useMutation({
        mutationFn: async ({ id, status }: { id: string; status: string }) => {
            const res = await api.patch(`/admin/bookings/${id}/status`, { status });
            return res.data;
        },
        onSuccess: (data: any) => {
            const newStatus = data?.booking?.status || 'updated';
            toast({ title: "✅ Status Updated", description: newStatus === "pending_payment" ? data.message : `Booking status changed to "${newStatus.replace(/_/g, ' ')}".` });
            queryClient.invalidateQueries({ queryKey: ["/api/admin/bookings"] });
            queryClient.invalidateQueries({ queryKey: ["/api/admin/stats"] });
        },
        onError: (error: any) => {
            toast({
                title: "Error",
                description: error.response?.data?.message || "Failed to update booking status.",
                variant: "destructive",
            });
        },
    });

    // --- JOB ASSIGNMENT: Fetch providers by category for assignment dialog ---
    const { data: assignableProviders, isLoading: isLoadingAssignableProviders } = useQuery<any[]>({
        queryKey: ["/api/admin/service-providers-by-category", assignServiceType],
        queryFn: () => api.get(`/admin/service-providers-by-category?slug=${assignServiceType}`).then(r => r.data),
        enabled: !!assignBookingId && !!assignServiceType,
    });

    // --- JOB ASSIGNMENT: Assign provider to booking ---
    const assignBookingMutation = useMutation({
        mutationFn: async ({ bookingId, providerId }: { bookingId: string; providerId: string }) => {
            const res = await api.patch(`/admin/bookings/${bookingId}/assign`, { providerId });
            return res.data;
        },
        onSuccess: (data: any) => {
            toast({ title: "✅ Job Assigned!", description: data.message || "Provider has been assigned." });
            queryClient.invalidateQueries({ queryKey: ["/api/admin/bookings"] });
            queryClient.invalidateQueries({ queryKey: ["/api/admin/stats"] });
            setAssignBookingId(null);
            setAssignServiceType("");
        },
        onError: (error: any) => {
            toast({
                title: "Error",
                description: error.response?.data?.message || "Failed to assign provider.",
                variant: "destructive",
            });
        },
    });

    // --- RIDER ASSIGNMENT: Riders list for the picker dialog ---
    const { data: riders, isLoading: isLoadingRiders } = useQuery<any[]>({
        queryKey: ["/api/admin/riders"],
        queryFn: () => api.get("/admin/riders").then(r => r.data),
        enabled: !!assignRiderOrder,
        refetchInterval: assignRiderOrder ? 15000 : false,
    });

    // --- RIDER ASSIGNMENT: Assign / reassign / remove rider on an order ---
    const assignRiderMutation = useMutation({
        mutationFn: async ({ type, id, riderId }: { type: string; id: string; riderId: string | null }) => {
            const res = await api.patch(`/admin/orders/${type}/${id}/assign-rider`, { riderId });
            return res.data;
        },
        onSuccess: (data: any) => {
            toast({ title: "🛵 Rider Updated", description: data.message || "Rider assignment saved." });
            queryClient.invalidateQueries({ queryKey: ["/api/admin/orders"] });
            queryClient.invalidateQueries({ queryKey: ["/api/admin/riders"] });
            setAssignRiderOrder(null);
        },
        onError: (error: any) => {
            toast({
                title: "Error",
                description: error.response?.data?.message || "Failed to assign rider.",
                variant: "destructive",
            });
        },
    });

    const broadcastMutation = useMutation({
        mutationFn: (data: { audience: string; title: string; message: string; navigateTo?: string; imageUrl?: string }) =>
            api.post("/admin/broadcast", data).then(r => r.data),
        onSuccess: (data: any) => {
            toast({
                title: "📨 Broadcast Sent!",
                description: `Delivered to ${data.sent}/${data.total} devices`,
            });
            setBroadcastTitle("");
            setBroadcastMessage("");
            setBroadcastLink("");
        },
        onError: (error: any) => {
            toast({ title: "Error", description: error.response?.data?.message || "Broadcast failed", variant: "destructive" });
        },
    });

    const { data: searchResults, isLoading: isSearchLoading } = useQuery({
        queryKey: ["/api/admin/search-items", featuredSearch, featuredType],
        queryFn: () => {
            if (!featuredSearch) return [];
            return api.get(`/admin/search-items?query=${featuredSearch}&type=${featuredType}`).then(r => r.data);
        },
        enabled: activeTab === 'featured' && featuredSearch.length > 0,
    });

    // --- PLATFORM STATUS TOGGLE ---
    const { data: platformStatus } = useQuery<{ servicesEnabled: boolean }>({
        queryKey: ["/api/admin/platform-status"],
        queryFn: () => api.get("/admin/platform-status").then(r => r.data),
        refetchInterval: 15000,
    });

    const { data: foodPause } = useQuery<{ active: boolean; until: string; attempts: { at: string; orderType: string; name: string; phone: string; amount: string; items: string }[] }>({
        queryKey: ["/api/admin/food-pause-attempts"],
        queryFn: () => api.get("/admin/food-pause-attempts").then(r => r.data),
        refetchInterval: 10000,
    });

    const togglePlatformMutation = useMutation({
        mutationFn: (enabled: boolean) =>
            api.put("/admin/platform-status", { servicesEnabled: enabled }).then(r => r.data),
        onSuccess: (data: any) => {
            queryClient.invalidateQueries({ queryKey: ["/api/admin/platform-status"] });
            toast({
                title: data.servicesEnabled ? "✅ Services OPEN" : "🔴 Services CLOSED",
                description: data.message,
            });
        },
        onError: (error: any) => {
            toast({ title: "Error", description: error.response?.data?.message || "Failed to toggle", variant: "destructive" });
        },
    });

    const togglePopularMutation = useMutation({
        mutationFn: (data: { type: string; id: string; isPopular: boolean }) =>
            api.post("/admin/toggle-popular", data).then(r => r.data),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ["/api/admin/search-items"] });
            toast({ title: "Updated", description: "Updated popular status successfully" });
        },
        onError: (error: any) => {
            toast({ title: "Error", description: error.response?.data?.message || "Failed to update", variant: "destructive" });
        }
    });

    const handleLogout = async () => {
        try {
            await logout();
            setLocation("/login?mode=login");
        } catch (e) { }
    };

    // Create Provider Mutation
    const createProviderMutation = useMutation({
        mutationFn: (data: any) => api.post("/admin/create-provider", data).then(r => r.data),
        onSuccess: (data: any) => {
            toast({ title: "✅ Provider Created", description: data.message || "Provider account created successfully!" });
            queryClient.invalidateQueries({ queryKey: ["/api/admin/providers"] });
            queryClient.invalidateQueries({ queryKey: ["/api/admin/users"] });
            queryClient.invalidateQueries({ queryKey: ["/api/admin/stats"] });
            // Reset form
            setCpPhone(""); setCpEmail(""); setCpPassword(""); setCpBusinessName(""); setCpCategoryId(""); setCpAddress("");
            setShowCreateProvider(false);
        },
        onError: (error: any) => {
            toast({ title: "❌ Failed", description: error?.response?.data?.message || error.message || "Could not create provider.", variant: "destructive" });
        },
    });

    // Order type breakdown
    const groceryCount = orders?.filter(o => o.orderType === 'grocery').length || 0;
    const streetFoodCount = orders?.filter(o => o.orderType === 'street_food').length || 0;
    const restaurantCount = orders?.filter(o => o.orderType === 'restaurant').length || 0;

    // Recent activity (latest 8)
    const recentActivity = orders?.slice(0, 8) || [];

    // Filtered data
    const filteredOrders = orders?.filter(o =>
        !searchQuery || o.id.toLowerCase().includes(searchQuery.toLowerCase()) ||
        o.orderType.includes(searchQuery.toLowerCase()) ||
        o.status?.toLowerCase().includes(searchQuery.toLowerCase())
    );

    const filteredBookings = allBookings?.filter(b => {
        if (!searchQuery) return true;
        const q = searchQuery.toLowerCase();
        return b.serviceType.toLowerCase().includes(q) ||
            b.status?.toLowerCase().includes(q) ||
            b.user?.username?.toLowerCase().includes(q) ||
            b.user?.phone?.toLowerCase().includes(q) ||
            b.userPhone?.toLowerCase().includes(q) ||
            b.userAddress?.toLowerCase().includes(q) ||
            b.provider?.businessName?.toLowerCase().includes(q) ||
            b.serviceOffering?.name?.toLowerCase().includes(q) ||
            b.problem?.name?.toLowerCase().includes(q);
    });

    const filteredProviders = providers?.filter(p =>
        !searchQuery || p.businessName.toLowerCase().includes(searchQuery.toLowerCase()) ||
        p.categoryName.toLowerCase().includes(searchQuery.toLowerCase())
    );

    const filteredUsers = allUsers?.filter(u =>
        !searchQuery || u.username.toLowerCase().includes(searchQuery.toLowerCase()) ||
        u.email.toLowerCase().includes(searchQuery.toLowerCase())
    );

    const isStreetFoodAdmin = user?.username === "streetfood_admin";
    const activeOrderCount = orders?.filter(isActiveOrder).length || 0;
    const activeBookingCount = allBookings?.filter(b => !["completed", "cancelled", "declined"].includes(b.status || "pending")).length || 0;

    const navGroups: AdminNavGroup[] = isStreetFoodAdmin
        ? [{ label: "Street Food", items: [{ id: "street_food", label: "Street Food Dashboard", icon: Sandwich }] }]
        : [
            { label: "Dashboard", items: [
                { id: "overview", label: "Overview", icon: BarChart3 },
                { id: "analytics", label: "User Analytics", icon: Activity },
            ] },
            { label: "Operations", items: [
                { id: "orders", label: "Orders", icon: ShoppingCart, badge: activeOrderCount },
                { id: "bookings", label: "Bookings", icon: CalendarCheck, badge: activeBookingCount },
                { id: "rider_settlements", label: "Rider Settlements", icon: Wallet },
            ] },
            { label: "Catalogue", items: [
                { id: "providers", label: "Providers", icon: Store },
                { id: "restaurant_pricing", label: "Restaurant Pricing", icon: UtensilsCrossed },
                { id: "street_food", label: "Street Food", icon: Sandwich },
                { id: "featured", label: "Featured", icon: Star },
                { id: "display_order", label: "Display Order", icon: ArrowUpDown },
                { id: "properties", label: "Properties", icon: Home },
                { id: "phone_listings", label: "Phone Listings", icon: Smartphone },
            ] },
            { label: "People", items: [
                { id: "manager", label: "Manager", icon: ShieldCheck },
                { id: "users", label: "Users", icon: Users },
                { id: "qr_people", label: "QR People", icon: QrCode },
                { id: "technician_forms", label: "Technician Forms", icon: Wrench },
            ] },
            { label: "Marketing", items: [
                { id: "broadcast", label: "Broadcast", icon: Send },
                { id: "promotions", label: "Promotions", icon: Megaphone },
                { id: "coupons", label: "Coupons", icon: TicketPercent },
            ] },
        ];

    const goToTab = (id: string, filter: OrderFilter = "all") => {
        if (!isAdminTab(id)) return;
        setActiveTab(id);
        setSearchQuery("");
        setOrderFilter(filter);
        window.history.replaceState(null, "", `#${id}`);
        window.scrollTo({ top: 0 });
    };

    const visibleOrders = filteredOrders?.filter(o => orderMatchesFilter(o, orderFilter));
    const ordersNow = {
        waiting: orders?.filter(o => orderMatchesFilter(o, "waiting")).length || 0,
        preparing: orders?.filter(o => orderMatchesFilter(o, "preparing")).length || 0,
        onTheWay: orders?.filter(o => orderMatchesFilter(o, "on_the_way")).length || 0,
        noRider: orders?.filter(o => orderMatchesFilter(o, "no_rider")).length || 0,
    };

    const section = isStreetFoodAdmin && activeTab === "street_food"
        ? { title: "Street Food Dashboard", description: "Street food vendors and their menus" }
        : SECTION_META[activeTab];

    if (!user || user.role !== 'admin') {
        return (
            <div className="min-h-screen bg-[#0a0e1a] flex items-center justify-center">
                <div className="text-center">
                    <Loader2 className="h-10 w-10 animate-spin text-blue-500 mx-auto mb-4" />
                    <p className="text-gray-400">Checking access...</p>
                </div>
            </div>
        );
    }

    return (
        <AdminShell
            groups={navGroups}
            activeId={activeTab}
            onSelect={goToTab}
            title={section.title}
            description={section.description}
            roleLabel={isStreetFoodAdmin ? "Street Food Vendor Manager" : "Admin Console"}
            bottomNavIds={["overview", "orders", "bookings", "providers"]}
            onPrintBill={() => setLocation("/billing")}
            onLogout={handleLogout}
        >

                {/* ═══ FOOD PAUSE: order attempts while food is paused ═══ */}
                {foodPause && (foodPause.active || foodPause.attempts.length > 0) && (
                    <div className="rounded-2xl border border-amber-500/40 bg-amber-900/20 p-5">
                        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                            <h3 className="text-base font-bold text-amber-300">
                                {foodPause.active ? "⏸️ Food ordering paused till 3:00 PM (technical update)" : "✅ Food pause is over: orders are open again"}
                            </h3>
                            <span className="text-sm font-semibold text-amber-200">
                                {foodPause.attempts.length} order attempt{foodPause.attempts.length === 1 ? "" : "s"} blocked
                            </span>
                        </div>
                        {foodPause.attempts.length === 0 ? (
                            <p className="text-sm text-gray-400">No one has tried to order yet.</p>
                        ) : (
                            <div className="space-y-2 max-h-72 overflow-y-auto">
                                {foodPause.attempts.map((a, i) => (
                                    <div key={i} className="rounded-xl bg-black/30 px-3 py-2 text-sm text-gray-200">
                                        <div className="flex flex-wrap justify-between gap-2">
                                            <span className="font-semibold">{a.name} • <a href={`tel:${a.phone}`} className="text-blue-400">{a.phone}</a></span>
                                            <span className="text-gray-400">
                                                {new Date(a.at).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" })}
                                                {" • "}{a.orderType === "restaurant" ? "Restaurant" : "Street food"}
                                                {a.amount ? ` • ₹${a.amount}` : ""}
                                            </span>
                                        </div>
                                        {a.items && <div className="text-gray-400 mt-0.5">{a.items}</div>}
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                )}

                {/* ═══ OVERVIEW TAB ═══ */}
                {activeTab === "overview" && (
                    <>
                        <AdminGroceryCatalog />

                        {/* ─── Platform Services Toggle ─── */}
                        <div className={`rounded-2xl border p-5 transition-all duration-500 ${
                            platformStatus?.servicesEnabled !== false
                                ? 'bg-gradient-to-r from-emerald-900/30 to-emerald-800/20 border-emerald-500/30'
                                : 'bg-gradient-to-r from-red-900/30 to-red-800/20 border-red-500/30'
                        }`}>
                            <div className="flex items-center justify-between">
                                <div className="flex items-center gap-4">
                                    <div className={`w-12 h-12 rounded-xl flex items-center justify-center transition-colors ${
                                        platformStatus?.servicesEnabled !== false
                                            ? 'bg-emerald-500/20'
                                            : 'bg-red-500/20'
                                    }`}>
                                        <Power className={`h-6 w-6 ${
                                            platformStatus?.servicesEnabled !== false ? 'text-emerald-400' : 'text-red-400'
                                        }`} />
                                    </div>
                                    <div>
                                        <h3 className="text-base font-bold">
                                            Platform Services
                                        </h3>
                                        <p className={`text-sm font-medium ${
                                            platformStatus?.servicesEnabled !== false ? 'text-emerald-400' : 'text-red-400'
                                        }`}>
                                            {platformStatus?.servicesEnabled !== false ? '🟢 All services are OPEN' : '🔴 All services are CLOSED'}
                                        </p>
                                        <p className="text-xs text-gray-500 mt-0.5">
                                            {platformStatus?.servicesEnabled !== false
                                                ? 'Customers can place orders & bookings'
                                                : 'No new orders or bookings will be accepted'
                                            }
                                        </p>
                                    </div>
                                </div>
                                <AlertDialog>
                                    <AlertDialogTrigger asChild>
                                        <div className="flex items-center gap-3 cursor-pointer">
                                            <Switch
                                                checked={platformStatus?.servicesEnabled !== false}
                                                className="data-[state=checked]:bg-emerald-500 data-[state=unchecked]:bg-red-500"
                                            />
                                        </div>
                                    </AlertDialogTrigger>
                                    <AlertDialogContent className="bg-[#111827] border-white/10 text-white">
                                        <AlertDialogHeader>
                                            <AlertDialogTitle>
                                                {platformStatus?.servicesEnabled !== false
                                                    ? '🔴 Close All Services?'
                                                    : '✅ Open All Services?'
                                                }
                                            </AlertDialogTitle>
                                            <AlertDialogDescription className="text-gray-400">
                                                {platformStatus?.servicesEnabled !== false
                                                    ? 'This will block all new orders and bookings. Customers will see a "Services Closed" message. Existing orders will not be affected.'
                                                    : 'This will re-enable all services. Customers will be able to place orders and bookings again.'
                                                }
                                            </AlertDialogDescription>
                                        </AlertDialogHeader>
                                        <AlertDialogFooter>
                                            <AlertDialogCancel className="bg-white/5 hover:bg-white/10 text-white border-0">Cancel</AlertDialogCancel>
                                            <AlertDialogAction
                                                onClick={() => togglePlatformMutation.mutate(!(platformStatus?.servicesEnabled !== false))}
                                                className={platformStatus?.servicesEnabled !== false
                                                    ? 'bg-red-600 hover:bg-red-700 text-white'
                                                    : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                                                }
                                            >
                                                {togglePlatformMutation.isPending ? (
                                                    <Loader2 className="h-4 w-4 animate-spin mr-2" />
                                                ) : null}
                                                {platformStatus?.servicesEnabled !== false ? 'Yes, Close Services' : 'Yes, Open Services'}
                                            </AlertDialogAction>
                                        </AlertDialogFooter>
                                    </AlertDialogContent>
                                </AlertDialog>
                            </div>
                        </div>

                        {/* Stat Cards */}
                        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                            {statsLoading ? (
                                Array(4).fill(0).map((_, i) => (
                                    <div key={i} className="rounded-2xl bg-[#111827] border border-white/5 p-5 animate-pulse">
                                        <div className="h-20 bg-white/5 rounded-lg" />
                                    </div>
                                ))
                            ) : stats ? (
                                <>
                                    <StatCard icon={ShoppingCart} tone="orange" value={stats.ordersToday} label="Orders today" sub={`${stats.totalOrders} in total`} onClick={() => goToTab("orders")} />
                                    <StatCard icon={IndianRupee} tone="emerald" value={`₹${parseFloat(stats.revenueToday).toLocaleString("en-IN")}`} label="Revenue today" />
                                    <StatCard icon={CalendarCheck} tone="purple" value={stats.bookingsToday} label="Bookings today" sub={`${stats.totalBookings} in total`} onClick={() => goToTab("bookings")} />
                                    <StatCard icon={Users} tone="blue" value={stats.totalUsers} label="Users" sub={`${stats.totalProviders} providers`} onClick={() => goToTab("users")} />
                                </>
                            ) : null}
                        </div>

                        {/* Orders right now: tap a box to see those orders */}
                        <div className="rounded-2xl bg-[#111827] border border-white/5 p-5">
                            <div className="flex items-center justify-between mb-4">
                                <h3 className="text-sm font-semibold text-gray-300 flex items-center gap-2">
                                    <Truck className="h-4 w-4 text-gray-500" /> Orders right now
                                </h3>
                                <button onClick={() => goToTab("orders", "active")} className="text-xs text-blue-400 hover:text-blue-300 flex items-center gap-1">
                                    All active <ChevronRight className="h-3 w-3" />
                                </button>
                            </div>
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                                {([
                                    { key: "waiting", label: "Waiting", value: ordersNow.waiting, icon: Clock, cls: "text-amber-300 bg-amber-500/10 border-amber-500/20" },
                                    { key: "preparing", label: "Being prepared", value: ordersNow.preparing, icon: Package, cls: "text-violet-300 bg-violet-500/10 border-violet-500/20" },
                                    { key: "on_the_way", label: "On the way", value: ordersNow.onTheWay, icon: Truck, cls: "text-sky-300 bg-sky-500/10 border-sky-500/20" },
                                    { key: "no_rider", label: "No rider yet", value: ordersNow.noRider, icon: Bike, cls: ordersNow.noRider > 0 ? "text-red-300 bg-red-500/10 border-red-500/30" : "text-gray-400 bg-white/[0.03] border-white/5" },
                                ] as const).map(b => (
                                    <button
                                        key={b.key}
                                        type="button"
                                        onClick={() => goToTab("orders", b.key)}
                                        className={`rounded-xl border px-4 py-3 text-left transition-colors hover:brightness-125 ${b.cls}`}
                                    >
                                        <div className="flex items-center gap-2 text-xs font-medium">
                                            <b.icon className="h-3.5 w-3.5" /> {b.label}
                                        </div>
                                        <p className="text-2xl font-bold mt-1 tabular-nums">{b.value}</p>
                                    </button>
                                ))}
                            </div>
                        </div>

                        {/* Charts + Activity Row */}
                        <div className="grid lg:grid-cols-3 gap-4">
                            {/* Order Breakdown Donut */}
                            <div className="rounded-2xl bg-[#111827] border border-white/5 p-6">
                                <h3 className="text-sm font-semibold text-gray-300 mb-5 flex items-center gap-2">
                                    <BarChart3 className="h-4 w-4 text-gray-500" /> Order Breakdown
                                </h3>
                                <div className="flex items-center justify-center mb-5">
                                    <DonutChart segments={[
                                        { value: groceryCount, color: "#22c55e", label: "Grocery" },
                                        { value: streetFoodCount, color: "#f97316", label: "Street Food" },
                                        { value: restaurantCount, color: "#ef4444", label: "Restaurant" },
                                    ]} size={140} />
                                </div>
                                <div className="space-y-2">
                                    <div className="flex items-center justify-between text-sm">
                                        <div className="flex items-center gap-2">
                                            <div className="w-2.5 h-2.5 rounded-full bg-green-500" />
                                            <span className="text-gray-400">Grocery</span>
                                        </div>
                                        <span className="font-medium">{groceryCount}</span>
                                    </div>
                                    <div className="flex items-center justify-between text-sm">
                                        <div className="flex items-center gap-2">
                                            <div className="w-2.5 h-2.5 rounded-full bg-orange-500" />
                                            <span className="text-gray-400">Street Food</span>
                                        </div>
                                        <span className="font-medium">{streetFoodCount}</span>
                                    </div>
                                    <div className="flex items-center justify-between text-sm">
                                        <div className="flex items-center gap-2">
                                            <div className="w-2.5 h-2.5 rounded-full bg-red-500" />
                                            <span className="text-gray-400">Restaurant</span>
                                        </div>
                                        <span className="font-medium">{restaurantCount}</span>
                                    </div>
                                </div>
                            </div>

                            {/* Recent Activity Feed */}
                            <div className="lg:col-span-2 rounded-2xl bg-[#111827] border border-white/5 p-6">
                                <div className="flex items-center justify-between mb-5">
                                    <h3 className="text-sm font-semibold text-gray-300 flex items-center gap-2">
                                        <Activity className="h-4 w-4 text-gray-500" /> Recent Activity
                                    </h3>
                                    <button onClick={() => goToTab("orders")} className="text-xs text-blue-400 hover:text-blue-300 flex items-center gap-1">
                                        View All <ChevronRight className="h-3 w-3" />
                                    </button>
                                </div>
                                <div className="space-y-2">
                                    {recentActivity.length === 0 && (
                                        <p className="text-gray-600 text-sm text-center py-8">No activity yet</p>
                                    )}
                                    {recentActivity.map((o) => (
                                        <div key={o.id} className="flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-white/[0.03] transition-colors">
                                            <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${o.orderType === 'grocery' ? 'bg-green-500/15' :
                                                o.orderType === 'street_food' ? 'bg-orange-500/15' : 'bg-red-500/15'
                                                }`}>
                                                {o.orderType === 'grocery' ? <ShoppingBasket className="h-4 w-4 text-green-400" /> :
                                                    o.orderType === 'street_food' ? <Sandwich className="h-4 w-4 text-orange-400" /> :
                                                        <UtensilsCrossed className="h-4 w-4 text-red-400" />}
                                            </div>
                                            <div className="flex-1 min-w-0">
                                                <div className="flex items-center gap-2">
                                                    <span className="text-sm font-medium capitalize">{o.orderType.replace("_", " ")}</span>
                                                    <span className={`text-[10px] px-2 py-0.5 rounded-full border ${statusColor(o.status)}`}>
                                                        {o.orderType === 'grocery' ? groceryStaffLabel(o.status) : (o.status || 'pending').replace(/_/g, ' ')}
                                                    </span>
                                                </div>
                                                <span className="text-xs text-gray-600 font-mono">#{o.id.slice(0, 8)}</span>
                                            </div>
                                            <div className="text-right shrink-0">
                                                {o.amount && <p className="text-sm font-semibold">₹{parseFloat(o.amount).toFixed(0)}</p>}
                                                <p className="text-[10px] text-gray-600">{timeAgo(o.createdAt)}</p>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        </div>

                        {/* Quick Actions */}
                        <div className="grid sm:grid-cols-3 gap-4">
                            <button onClick={() => goToTab("analytics")} className="rounded-2xl bg-gradient-to-r from-blue-600/20 via-indigo-600/20 to-purple-600/20 border border-indigo-500/30 p-5 text-left hover:border-indigo-500/60 transition-all group shadow-md">
                                <Activity className="h-6 w-6 text-indigo-400 mb-3 group-hover:scale-110 transition-transform" />
                                <h4 className="font-semibold text-sm text-white flex items-center gap-1.5">
                                  User Behavior Analytics
                                  <span className="text-[10px] bg-indigo-500/30 text-indigo-300 px-1.5 py-0.5 rounded-full font-bold">LIVE</span>
                                </h4>
                                <p className="text-xs text-gray-400 mt-1">Dwell time, search queries, service popularity & navigation heatmaps</p>
                            </button>
                            <button onClick={() => goToTab("broadcast")} className="rounded-2xl bg-gradient-to-r from-blue-600/20 to-purple-600/20 border border-blue-500/20 p-5 text-left hover:border-blue-500/40 transition-all group">
                                <Send className="h-6 w-6 text-blue-400 mb-3 group-hover:translate-x-1 transition-transform" />
                                <h4 className="font-semibold text-sm">Send Notification</h4>
                                <p className="text-xs text-gray-500 mt-1">Broadcast to customers & providers</p>
                            </button>
                            <button onClick={() => goToTab("providers")} className="rounded-2xl bg-gradient-to-r from-purple-600/20 to-pink-600/20 border border-purple-500/20 p-5 text-left hover:border-purple-500/40 transition-all group">
                                <Store className="h-6 w-6 text-purple-400 mb-3 group-hover:translate-x-1 transition-transform" />
                                <h4 className="font-semibold text-sm">Manage Providers</h4>
                                <p className="text-xs text-gray-500 mt-1">View & verify service providers</p>
                            </button>
                            <button onClick={() => goToTab("users")} className="rounded-2xl bg-gradient-to-r from-emerald-600/20 to-teal-600/20 border border-emerald-500/20 p-5 text-left hover:border-emerald-500/40 transition-all group">
                                <Users className="h-6 w-6 text-emerald-400 mb-3 group-hover:translate-x-1 transition-transform" />
                                <h4 className="font-semibold text-sm">User Management</h4>
                                <p className="text-xs text-gray-500 mt-1">View all registered users</p>
                            </button>
                        </div>
                    </>
                )}

                {/* ═══ NON-OVERVIEW TABS: Search Bar (Exclude Broadcast and Featured) ═══ */}
                {activeTab !== "overview" && activeTab !== "broadcast" && activeTab !== "featured" && activeTab !== "street_food" && activeTab !== "display_order" && activeTab !== "promotions" && activeTab !== "analytics" && activeTab !== "rider_settlements" && activeTab !== "restaurant_pricing" && activeTab !== "coupons" && activeTab !== "qr_people" && activeTab !== "technician_forms" && activeTab !== "manager" && (
                    <div className="relative max-w-5xl mx-auto">
                        <Search className="absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-500" />
                        <input
                            type="search"
                            placeholder={`Search ${section.title.toLowerCase()}...`}
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            className="w-full pl-11 pr-4 py-3 rounded-xl bg-[#111827] border border-white/10 text-base text-white placeholder-gray-500 focus:outline-none focus:border-blue-500/60 transition-colors"
                        />
                    </div>
                )}

                {/* ═══ USER ANALYTICS TAB ═══ */}
                {activeTab === "analytics" && (
                    <AdminUserAnalytics />
                )}

                {/* ═══ ORDERS TAB ═══ */}
                {activeTab === "orders" && (
                    <div className="max-w-5xl mx-auto rounded-3xl bg-[#111827] border border-white/5 overflow-hidden shadow-lg">
                        <div className="px-6 py-5 border-b border-white/5 flex items-center justify-between flex-wrap gap-3">
                            <h3 className="font-semibold flex items-center gap-2 text-lg">
                                <ShoppingCart className="h-5 w-5 text-gray-400" /> All Orders
                            </h3>
                            <div className="flex items-center gap-3">
                                <span className="text-sm text-gray-500 px-3 py-1 bg-white/5 rounded-full">{visibleOrders?.length || 0} results</span>
                                <AlertDialog>
                                    <AlertDialogTrigger asChild>
                                        <Button
                                            variant="ghost"
                                            size="sm"
                                            className="bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 hover:bg-emerald-500/25 rounded-lg px-3 py-1.5 h-auto text-xs font-semibold gap-1.5"
                                            disabled={markAllDeliveredMutation.isPending}
                                        >
                                            {markAllDeliveredMutation.isPending ? (
                                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                            ) : (
                                                <CheckCircle className="h-3.5 w-3.5" />
                                            )}
                                            Mark All Delivered
                                        </Button>
                                    </AlertDialogTrigger>
                                    <AlertDialogContent className="bg-[#111827] border-white/10 text-white">
                                        <AlertDialogHeader>
                                            <AlertDialogTitle>📦 Mark ALL orders as Delivered?</AlertDialogTitle>
                                            <AlertDialogDescription className="text-gray-400">
                                                This will mark <span className="text-emerald-400 font-semibold">every pending, accepted, preparing, and in-transit order</span> across Grocery, Street Food, and Restaurant as <span className="text-emerald-400 font-semibold">Delivered</span>. Only already-delivered and cancelled orders will be skipped. This action cannot be undone.
                                            </AlertDialogDescription>
                                        </AlertDialogHeader>
                                        <AlertDialogFooter>
                                            <AlertDialogCancel className="bg-white/5 hover:bg-white/10 text-white border-0">Cancel</AlertDialogCancel>
                                            <AlertDialogAction
                                                onClick={() => markAllDeliveredMutation.mutate()}
                                                className="bg-emerald-600 hover:bg-emerald-700 text-white border-0"
                                            >
                                                {markAllDeliveredMutation.isPending && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
                                                Yes, Mark All Delivered
                                            </AlertDialogAction>
                                        </AlertDialogFooter>
                                    </AlertDialogContent>
                                </AlertDialog>
                            </div>
                        </div>
                        {/* Status filter */}
                        <div className="px-4 sm:px-6 py-3 border-b border-white/5 flex gap-2 overflow-x-auto">
                            {([
                                ["all", "All"],
                                ["active", "Active"],
                                ["waiting", "Waiting"],
                                ["preparing", "Being prepared"],
                                ["on_the_way", "On the way"],
                                ["no_rider", "No rider"],
                                ["done", "Delivered"],
                                ["cancelled", "Cancelled"],
                            ] as const).map(([id, label]) => {
                                const count = filteredOrders?.filter(o => orderMatchesFilter(o, id)).length || 0;
                                const on = orderFilter === id;
                                return (
                                    <button
                                        key={id}
                                        type="button"
                                        onClick={() => setOrderFilter(id)}
                                        className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${on
                                            ? "bg-blue-600 border-blue-500 text-white"
                                            : "bg-white/[0.03] border-white/10 text-gray-400 hover:text-white"
                                            }`}
                                    >
                                        {label} <span className={on ? "text-blue-100" : "text-gray-600"}>{count}</span>
                                    </button>
                                );
                            })}
                        </div>
                        <div className="divide-y divide-white/5">
                            {!visibleOrders || visibleOrders.length === 0 ? (
                                <p className="text-center text-gray-600 py-12">No orders found</p>
                            ) : visibleOrders.map(o => (
                                <div key={o.id} className="group">
                                    <div 
                                        className="flex items-center gap-4 px-6 py-4 hover:bg-white/[0.02] transition-colors cursor-pointer"
                                        onClick={() => setExpandedOrderId(expandedOrderId === o.id ? null : o.id)}
                                    >
                                        <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${o.orderType === 'grocery' ? 'bg-green-500/15' :
                                            o.orderType === 'street_food' ? 'bg-orange-500/15' : 'bg-red-500/15'
                                            }`}>
                                            {o.orderType === 'grocery' ? <ShoppingBasket className="h-5 w-5 text-green-400" /> :
                                                o.orderType === 'street_food' ? <Sandwich className="h-5 w-5 text-orange-400" /> :
                                                    <UtensilsCrossed className="h-5 w-5 text-red-400" />}
                                        </div>
                                        <div className="flex-1 min-w-0">
                                            <div className="flex items-center gap-2 flex-wrap">
                                                <span className="font-mono text-sm text-gray-400">#{o.id.slice(0, 10)}</span>
                                                <span className="text-sm font-medium capitalize text-gray-100">{o.orderType.replace("_", " ")}</span>
                                                <span className={`text-[11px] px-2.5 py-0.5 rounded-full border font-medium ${statusColor(o.status)}`}>
                                                    {o.orderType === 'grocery' ? groceryStaffLabel(o.status) : (o.status || 'pending').replace(/_/g, ' ')}
                                                </span>
                                                {o.paymentMethod === 'cod' && (
                                                    <span className="text-[10px] px-2 py-0.5 rounded bg-orange-500/20 text-orange-400 border border-orange-500/30 font-bold uppercase tracking-wider">
                                                        COD
                                                    </span>
                                                )}
                                                {o.paymentMethod === 'online' && (
                                                    <span className="text-[10px] px-2 py-0.5 rounded bg-blue-500/20 text-blue-400 border border-blue-500/30 font-bold uppercase tracking-wider">
                                                        PAID Online
                                                    </span>
                                                )}
                                                {CANCELLED_STATUSES.includes(o.status || '') && o.paidOnline && (
                                                    <span className="text-[10px] px-2 py-0.5 rounded bg-yellow-500/20 text-yellow-300 border border-yellow-500/40 font-bold">
                                                        Refund in Razorpay
                                                    </span>
                                                )}
                                                {/* Rider Badge */}
                                                {o.rider ? (
                                                    <span className={`text-[10px] px-2 py-0.5 rounded border font-bold inline-flex items-center gap-1 ${riderAcceptanceBadge(o).className}`}>
                                                        <Bike className="h-3 w-3" /> {o.rider.username} · {riderAcceptanceBadge(o).label}
                                                    </span>
                                                ) : o.status && !['cancelled', 'delivered', 'completed', 'declined'].includes(o.status) ? (
                                                    <span className="text-[10px] px-2 py-0.5 rounded bg-red-500/15 text-red-300 border border-red-500/30 font-bold inline-flex items-center gap-1">
                                                        <Bike className="h-3 w-3" /> No rider
                                                    </span>
                                                ) : null}
                                                {/* Delivery Time Slot Badge */}
                                                {o.deliveryMode === 'scheduled' && o.scheduledDeliveryTime ? (
                                                    <span className="text-[10px] px-2 py-0.5 rounded bg-amber-500/20 text-amber-400 border border-amber-500/30 font-bold">
                                                        📅 {o.scheduledDeliveryTime}
                                                    </span>
                                                ) : (
                                                    <span className="text-[10px] px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 font-bold">
                                                        ⚡ Now
                                                    </span>
                                                )}
                                            </div>
                                            {o.user && (
                                                <div className="flex items-center gap-2 mt-1 flex-wrap">
                                                    <span className="text-sm text-gray-300 font-medium">{o.user.username}</span>
                                                    {(o.user.phone) && (
                                                        <a
                                                            href={`tel:${o.user.phone}`}
                                                            onClick={(e) => e.stopPropagation()}
                                                            className="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full bg-green-500/15 text-green-400 border border-green-500/30 hover:bg-green-500/25 active:bg-green-500/35 transition-colors"
                                                        >
                                                            <Phone className="h-3 w-3" />
                                                            {o.user.phone}
                                                        </a>
                                                    )}
                                                    {o.provider && o.provider.businessName && o.provider.businessName !== 'Unknown' && (
                                                        <div className="flex items-center gap-1">
                                                            <span className="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full bg-purple-500/15 text-purple-400 border border-purple-500/30">
                                                                <Store className="h-3 w-3" />
                                                                {o.provider.businessName}
                                                            </span>
                                                            {o.provider.phone && (
                                                                <a
                                                                    href={`tel:${o.provider.phone}`}
                                                                    onClick={(e) => e.stopPropagation()}
                                                                    className="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full bg-blue-500/15 text-blue-400 border border-blue-500/30 hover:bg-blue-500/25 active:bg-blue-500/35 transition-colors"
                                                                >
                                                                    <Phone className="h-3 w-3" />
                                                                    {o.provider.phone}
                                                                </a>
                                                            )}
                                                        </div>
                                                    )}
                                                </div>
                                            )}
                                            {o.provider && o.provider.businessName && o.provider.businessName !== 'Unknown' && !o.user && (
                                                <div className="flex items-center gap-2 mt-1">
                                                    <p className="text-xs text-purple-400 flex items-center gap-1">
                                                        <Store className="h-3 w-3" />
                                                        {o.provider.businessName}
                                                    </p>
                                                    {o.provider.phone && (
                                                        <a
                                                            href={`tel:${o.provider.phone}`}
                                                            onClick={(e) => e.stopPropagation()}
                                                            className="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full bg-blue-500/15 text-blue-400 border border-blue-500/30 hover:bg-blue-500/25 active:bg-blue-500/35 transition-colors"
                                                        >
                                                            <Phone className="h-3 w-3" />
                                                            {o.provider.phone}
                                                        </a>
                                                    )}
                                                </div>
                                            )}
                                            {o.deliveryAddress && (
                                                <a
                                                    href={deliveryMapsUrl(o.deliveryAddress)}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    onClick={(e) => e.stopPropagation()}
                                                    className="flex items-start gap-1.5 mt-1 text-xs text-gray-400 hover:text-blue-400 active:text-blue-300 transition-colors group/addr"
                                                >
                                                    <MapPin className="h-3.5 w-3.5 shrink-0 mt-0.5 text-gray-500 group-hover/addr:text-blue-400" />
                                                    <span className="break-words leading-relaxed">{displayDeliveryAddress(o.deliveryAddress)}</span>
                                                    <Navigation className="h-3 w-3 shrink-0 mt-0.5 opacity-0 group-hover/addr:opacity-100 transition-opacity" />
                                                </a>
                                            )}
                                        </div>
                                        <div className="text-right shrink-0 flex items-center gap-3">
                                            <div>
                                                {o.amount && (
                                                    <p className="text-lg font-bold">
                                                        <span className="text-green-400">₹{parseFloat(o.amount).toFixed(0)}</span>
                                                        {o.settlement && (
                                                            <>
                                                                <span className="text-gray-500"> / </span>
                                                                <span className="text-amber-300">₹{o.settlement.restaurantBill.toFixed(0)}{o.settlement.missingPrices > 0 ? "+" : ""}</span>
                                                            </>
                                                        )}
                                                    </p>
                                                )}
                                                {o.couponCode && (
                                                    <p className="text-[11px] font-semibold text-pink-300" title="Coupon used on this order">
                                                        {/* discountAmount also holds the delivery fee paid for with coins */}
                                                        🎟️ {o.couponCode} −₹{Math.max(0, parseFloat(o.discountAmount || "0") - (o.coinsRedeemed ? DELIVERY_FEE : 0)).toFixed(0)}
                                                    </p>
                                                )}
                                                {parseFloat(o.gstAmount || "0") > 0 && (
                                                    <p className="text-[11px] font-semibold text-orange-300" title="GST charged by the restaurant, included in the total">
                                                        🧾 GST ₹{parseFloat(o.gstAmount || "0").toFixed(2)} incl.
                                                    </p>
                                                )}
                                                {!!o.coinsRedeemed && (
                                                    <p className="text-[11px] font-semibold text-amber-300" title="Customer paid the delivery fee with Express Coins">
                                                        🪙 Free delivery ({o.coinsRedeemed} coins)
                                                    </p>
                                                )}
                                                <p className="text-[11px] text-gray-500 mt-0.5">{timeAgo(o.createdAt)}</p>
                                            </div>
                                            <div className="text-gray-500 group-hover:text-gray-300 transition-colors">
                                                {expandedOrderId === o.id ? <ChevronUp className="h-5 w-5" /> : <ChevronDown className="h-5 w-5" />}
                                            </div>
                                        </div>
                                    </div>
                                    
                                    {/* Expandable Order Details */}
                                    {expandedOrderId === o.id && (
                                        <div className="bg-black/20 border-t border-white/5 px-6 py-4">
                                            <div className="flex items-center justify-between mb-3">
                                                <h4 className="text-sm font-semibold text-gray-300 flex items-center gap-2">
                                                    <Package className="h-4 w-4 text-gray-500" /> Order Items ({o.items?.length || 0})
                                                </h4>
                                                {/* Cancel Order Button — only for active orders */}
                                                {o.status && !['cancelled', 'delivered', 'completed'].includes(o.status) && (
                                                    <AlertDialog>
                                                        <AlertDialogTrigger asChild>
                                                            <Button
                                                                variant="ghost"
                                                                size="sm"
                                                                className="text-red-400 hover:text-red-300 hover:bg-red-500/15 border border-red-500/30 rounded-lg px-3 py-1.5 h-auto text-xs font-semibold gap-1.5"
                                                                disabled={cancelOrderMutation.isPending}
                                                            >
                                                                {cancelOrderMutation.isPending ? (
                                                                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                                                ) : (
                                                                    <XCircle className="h-3.5 w-3.5" />
                                                                )}
                                                                Cancel Order
                                                            </Button>
                                                        </AlertDialogTrigger>
                                                        <AlertDialogContent className="bg-[#111827] border-white/10 text-white">
                                                            <AlertDialogHeader>
                                                                <AlertDialogTitle>Cancel this order?</AlertDialogTitle>
                                                                <AlertDialogDescription className="text-gray-400">
                                                                    This will mark the order as <span className="text-red-400 font-semibold">cancelled</span>. The provider will no longer see it as an active order. This action cannot be undone.
                                                                </AlertDialogDescription>
                                                            </AlertDialogHeader>
                                                            <AlertDialogFooter>
                                                                <AlertDialogCancel className="bg-white/5 hover:bg-white/10 text-white border-0">Keep Order</AlertDialogCancel>
                                                                <AlertDialogAction
                                                                    onClick={() => cancelOrderMutation.mutate({ type: o.orderType, id: o.id })}
                                                                    className="bg-red-600 hover:bg-red-700 text-white border-0"
                                                                >
                                                                    Yes, Cancel Order
                                                                </AlertDialogAction>
                                                            </AlertDialogFooter>
                                                        </AlertDialogContent>
                                                    </AlertDialog>
                                                )}
                                            </div>

                                            {/* ─── Admin Order Status Controls ─── */}
                                            {o.status && !['cancelled', 'delivered', 'completed'].includes(o.status) && (() => {
                                                const statusFlow = ['pending', 'paid', 'accepted', 'preparing', 'ready_for_pickup', 'out_for_delivery', 'delivered'];
                                                const currentIdx = statusFlow.indexOf(o.status || 'pending');
                                                // Determine next possible statuses
                                                const nextStatuses = statusFlow.slice(Math.max(currentIdx + 1, 2)); // start from 'accepted' at minimum

                                                const statusButtons: { status: string; label: string; icon: React.ReactNode; color: string }[] = [
                                                    { status: 'accepted', label: 'Accept', icon: <CheckCircle className="h-3.5 w-3.5" />, color: 'bg-blue-500/15 text-blue-400 border-blue-500/30 hover:bg-blue-500/25' },
                                                    { status: 'preparing', label: 'Start Preparing', icon: <Clock className="h-3.5 w-3.5" />, color: 'bg-violet-500/15 text-violet-400 border-violet-500/30 hover:bg-violet-500/25' },
                                                    { status: 'ready_for_pickup', label: 'Ready for Pickup', icon: <Package className="h-3.5 w-3.5" />, color: 'bg-cyan-500/15 text-cyan-400 border-cyan-500/30 hover:bg-cyan-500/25' },
                                                    { status: 'out_for_delivery', label: 'Out for Delivery', icon: <Truck className="h-3.5 w-3.5" />, color: 'bg-indigo-500/15 text-indigo-400 border-indigo-500/30 hover:bg-indigo-500/25' },
                                                    { status: 'delivered', label: 'Mark Delivered', icon: <CheckCircle className="h-3.5 w-3.5" />, color: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30 hover:bg-emerald-500/25' },
                                                ];

                                                const availableButtons = statusButtons.filter(b => nextStatuses.includes(b.status));

                                                return availableButtons.length > 0 ? (
                                                    <div className="mb-4 p-3 rounded-xl bg-white/[0.02] border border-white/5">
                                                        <div className="flex items-center gap-2 mb-2.5">
                                                            <ShieldCheck className="h-4 w-4 text-amber-400" />
                                                            <span className="text-xs font-semibold text-amber-400 uppercase tracking-wider">Admin Controls</span>
                                                        </div>
                                                        {/* Status Progress Bar */}
                                                        <div className="flex items-center gap-1 mb-3">
                                                            {statusFlow.map((s, i) => {
                                                                const isCompleted = i <= currentIdx;
                                                                const isCurrent = i === currentIdx;
                                                                return (
                                                                    <div key={s} className="flex items-center gap-1 flex-1">
                                                                        <div className={`h-1.5 w-full rounded-full transition-all duration-300 ${
                                                                            isCompleted ? 'bg-emerald-500' : isCurrent ? 'bg-amber-500' : 'bg-white/10'
                                                                        }`} />
                                                                    </div>
                                                                );
                                                            })}
                                                        </div>
                                                        <div className="flex items-center gap-2 flex-wrap">
                                                            {availableButtons.map((btn) => (
                                                                <Button
                                                                    key={btn.status}
                                                                    variant="ghost"
                                                                    size="sm"
                                                                    className={`border rounded-lg px-3 py-1.5 h-auto text-xs font-semibold gap-1.5 transition-all ${btn.color}`}
                                                                    disabled={updateOrderStatusMutation.isPending}
                                                                    onClick={() => updateOrderStatusMutation.mutate({ type: o.orderType, id: o.id, status: btn.status })}
                                                                >
                                                                    {updateOrderStatusMutation.isPending ? (
                                                                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                                                    ) : (
                                                                        btn.icon
                                                                    )}
                                                                    {(o.orderType === 'grocery' && GROCERY_ACTION_LABEL[btn.status]) || btn.label}
                                                                </Button>
                                                            ))}
                                                        </div>
                                                    </div>
                                                ) : null;
                                            })()}

                                            {/* ─── Delivery Rider (admin assigns) ─── */}
                                            {o.status && !['cancelled', 'delivered', 'completed', 'declined'].includes(o.status) && (
                                                <div className="mb-4 p-3 rounded-xl bg-white/[0.02] border border-white/5 flex items-center justify-between gap-3 flex-wrap">
                                                    <div className="flex items-center gap-2 text-xs min-w-0">
                                                        <Bike className="h-4 w-4 text-sky-400 shrink-0" />
                                                        {o.rider ? (
                                                            <span className="text-gray-300 flex items-center gap-2 flex-wrap">
                                                                Rider: <span className="font-semibold text-gray-100">{o.rider.username}</span>
                                                                <span className={`text-[10px] px-2 py-0.5 rounded-full border font-bold ${riderAcceptanceBadge(o).className}`}>
                                                                    {riderAcceptanceBadge(o).label}
                                                                </span>
                                                                {o.rider.phone && (
                                                                    <a
                                                                        href={`tel:${o.rider.phone}`}
                                                                        onClick={(e) => e.stopPropagation()}
                                                                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-green-500/15 text-green-400 border border-green-500/30 hover:bg-green-500/25"
                                                                    >
                                                                        <Phone className="h-3 w-3" />{o.rider.phone}
                                                                    </a>
                                                                )}
                                                            </span>
                                                        ) : (
                                                            <span className="text-gray-400">No rider yet: pick one, or let online riders claim it when it's ready.</span>
                                                        )}
                                                    </div>
                                                    <div className="flex items-center gap-2">
                                                        {o.rider && o.status !== 'out_for_delivery' && (
                                                            <Button
                                                                variant="ghost"
                                                                size="sm"
                                                                className="text-red-400 hover:text-red-300 hover:bg-red-500/15 border border-red-500/30 rounded-lg px-3 py-1.5 h-auto text-xs font-semibold"
                                                                disabled={assignRiderMutation.isPending}
                                                                onClick={() => assignRiderMutation.mutate({ type: o.orderType, id: o.id, riderId: null })}
                                                            >
                                                                Remove
                                                            </Button>
                                                        )}
                                                        <Button
                                                            size="sm"
                                                            className="bg-sky-600 hover:bg-sky-700 text-white rounded-lg h-8 text-xs font-semibold gap-1.5"
                                                            onClick={() => setAssignRiderOrder(o)}
                                                        >
                                                            <UserPlus className="h-3.5 w-3.5" />
                                                            {o.rider ? 'Change Rider' : 'Assign Rider'}
                                                        </Button>
                                                    </div>
                                                </div>
                                            )}

                                            {/* ─── Print Bill (Bluetooth printer) ─── */}
                                            {o.status !== 'cancelled' && (
                                                <div className="mb-4 p-3 rounded-xl bg-white/[0.02] border border-white/5 flex items-center justify-between gap-3 flex-wrap">
                                                    <div className="flex items-center gap-2 text-xs text-gray-400">
                                                        <ReceiptText className="h-4 w-4 text-blue-400" />
                                                        {o.status === 'delivered'
                                                            ? 'Delivered: print the customer bill'
                                                            : 'Print Bill turns on once the order is delivered'}
                                                    </div>
                                                    <PrintOrderBillButton
                                                        orderType={o.orderType}
                                                        orderId={o.id}
                                                        disabled={o.status !== 'delivered'}
                                                        size="sm"
                                                        className="bg-blue-600 hover:bg-blue-700 text-white rounded-lg h-8 text-xs font-semibold"
                                                    />
                                                </div>
                                            )}

                                            {!o.items || o.items.length === 0 ? (
                                                <p className="text-sm text-gray-500 italic">No items details available.</p>
                                            ) : (
                                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                                    {o.items.map((item, idx) => (
                                                        <div key={idx} className="flex items-center gap-3 p-3 rounded-lg bg-white/[0.03] border border-white/5">
                                                            <div className="w-12 h-12 rounded-md bg-gray-800 overflow-hidden shrink-0 flex items-center justify-center border border-white/10">
                                                                {item.imageUrl ? (
                                                                    <img loading="lazy" decoding="async" src={item.imageUrl} alt={item.name} className="w-full h-full object-cover" />
                                                                ) : (
                                                                    <ImageIcon className="h-5 w-5 text-gray-600" />
                                                                )}
                                                            </div>
                                                            <div className="flex-1 min-w-0">
                                                                <h5 className="text-sm font-medium text-gray-200 truncate">{item.name}</h5>
                                                                <div className="flex items-center justify-between mt-1">
                                                                    <span className="text-xs text-gray-400">Qty: {item.quantity}</span>
                                                                    {/* green = our app price / yellow = restaurant's original price */}
                                                                    <span className="text-xs font-semibold">
                                                                        <span className="text-green-400">₹{parseFloat(item.price as unknown as string).toFixed(2)}</span>
                                                                        {item.restaurantPrice !== undefined && (
                                                                            <>
                                                                                <span className="text-gray-500"> / </span>
                                                                                {item.restaurantPrice === null
                                                                                    ? <span className="text-red-400">—</span>
                                                                                    : <span className="text-amber-300">₹{Number(item.restaurantPrice).toFixed(2)}</span>}
                                                                            </>
                                                                        )}
                                                                    </span>
                                                                </div>
                                                            </div>
                                                        </div>
                                                    ))}
                                                </div>
                                            )}
                                        </div>
                                    )}
                                </div>
                            ))}
                        </div>

                        {/* ═══ ASSIGN RIDER DIALOG ═══ */}
                        <Dialog open={!!assignRiderOrder} onOpenChange={(open) => { if (!open) setAssignRiderOrder(null); }}>
                            <DialogContent className="bg-[#111827] border-white/10 text-white sm:max-w-lg max-h-[80vh] overflow-y-auto">
                                <DialogHeader>
                                    <DialogTitle className="flex items-center gap-2">
                                        <Bike className="h-5 w-5 text-sky-400" />
                                        {assignRiderOrder?.rider ? 'Change Delivery Rider' : 'Assign Delivery Rider'}
                                    </DialogTitle>
                                    <p className="text-sm text-gray-400 mt-1">
                                        Order #{assignRiderOrder?.id.slice(0, 10)} · {assignRiderOrder?.orderType.replace('_', ' ')}
                                        {assignRiderOrder?.provider?.businessName && assignRiderOrder.provider.businessName !== 'Unknown' ? ` from ${assignRiderOrder.provider.businessName}` : ''}.
                                        {' '}The rider's phone will ring.
                                    </p>
                                </DialogHeader>
                                <div className="space-y-3 mt-4">
                                    {isLoadingRiders ? (
                                        <div className="flex justify-center py-8">
                                            <Loader2 className="h-6 w-6 animate-spin text-gray-400" />
                                        </div>
                                    ) : !Array.isArray(riders) || riders.length === 0 ? (
                                        <div className="text-center py-8">
                                            <p className="text-gray-500">No delivery riders registered yet.</p>
                                            <p className="text-xs text-gray-600 mt-1">Riders sign up through delivery partner onboarding.</p>
                                        </div>
                                    ) : (
                                        riders.map((r: any) => {
                                            const isCurrent = assignRiderOrder?.rider?.id === r.userId;
                                            return (
                                                <div
                                                    key={r.userId}
                                                    className={`flex items-center justify-between gap-3 p-3 rounded-xl border transition-colors ${
                                                        isCurrent ? 'border-sky-500/40 bg-sky-500/10' : 'border-white/5 bg-white/[0.02] hover:bg-white/[0.05]'
                                                    } ${!r.isActive ? 'opacity-50' : ''}`}
                                                >
                                                    <div className="flex-1 min-w-0">
                                                        <div className="flex items-center gap-2 flex-wrap">
                                                            <span className="font-medium text-sm text-gray-100">{r.username}</span>
                                                            {r.isOnline ? (
                                                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 font-bold">ONLINE</span>
                                                            ) : (
                                                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-gray-500/20 text-gray-400 border border-gray-500/30 font-bold">OFFLINE</span>
                                                            )}
                                                            {!r.isActive && (
                                                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-red-500/20 text-red-400 border border-red-500/30 font-bold">DEACTIVATED</span>
                                                            )}
                                                            <span className={`text-[10px] px-1.5 py-0.5 rounded font-bold border ${
                                                                r.activeOrders > 0 ? 'bg-amber-500/20 text-amber-400 border-amber-500/30' : 'bg-white/5 text-gray-400 border-white/10'
                                                            }`}>
                                                                {r.activeOrders > 0 ? `${r.activeOrders} active` : 'Free'}
                                                            </span>
                                                        </div>
                                                        <div className="flex items-center gap-3 mt-0.5 text-xs text-gray-500 flex-wrap">
                                                            {r.vehicleType && <span className="capitalize">{r.vehicleType}{r.vehicleNumber ? ` · ${r.vehicleNumber}` : ''}</span>}
                                                            <span>{r.totalDeliveries} deliveries</span>
                                                            {r.phone && (
                                                                <a href={`tel:${r.phone}`} className="text-green-400 hover:text-green-300">
                                                                    <Phone className="h-3 w-3 inline mr-0.5" />{r.phone}
                                                                </a>
                                                            )}
                                                        </div>
                                                    </div>
                                                    <Button
                                                        onClick={() => {
                                                            if (assignRiderOrder) {
                                                                assignRiderMutation.mutate({ type: assignRiderOrder.orderType, id: assignRiderOrder.id, riderId: r.userId });
                                                            }
                                                        }}
                                                        disabled={assignRiderMutation.isPending || isCurrent || !r.isActive}
                                                        className="bg-gradient-to-r from-sky-500 to-blue-600 hover:from-sky-600 hover:to-blue-700 text-white border-0 rounded-xl px-4 py-2 h-auto text-xs font-bold shadow-lg shadow-sky-500/20 shrink-0"
                                                    >
                                                        {assignRiderMutation.isPending ? (
                                                            <Loader2 className="h-4 w-4 animate-spin" />
                                                        ) : isCurrent ? 'Assigned' : 'Assign'}
                                                    </Button>
                                                </div>
                                            );
                                        })
                                    )}
                                </div>
                            </DialogContent>
                        </Dialog>
                    </div>
                )}

                {/* ═══ BOOKINGS TAB ═══ */}
                {activeTab === "bookings" && (
                    <div className="max-w-5xl mx-auto space-y-6">

                        {/* ─── UNASSIGNED BOOKINGS SECTION ─── */}
                        {(() => {
                            // Only electrician & plumber & phone-hub bookings can be unassigned — other services always show in main list
                            const serviceTypesWithAssignment = ['electrician', 'plumber', 'phone-hub'];
                            const terminalStatuses = ['cancelled', 'completed', 'declined'];
                            
                            const unassignedBookings = filteredBookings?.filter(b => 
                                !b.provider && 
                                serviceTypesWithAssignment.includes(b.serviceType) && 
                                !terminalStatuses.includes(b.status || '')
                            ) || [];
                            
                            const assignedBookings = filteredBookings?.filter(b => 
                                !!b.provider || 
                                !serviceTypesWithAssignment.includes(b.serviceType) || 
                                terminalStatuses.includes(b.status || '')
                            ) || [];

                            return (
                                <>
                                    {/* Unassigned Bookings */}
                                    {unassignedBookings.length > 0 && (
                                        <div className="rounded-3xl bg-red-950/30 border border-red-500/20 overflow-hidden shadow-lg">
                                            <div className="px-6 py-5 border-b border-red-500/20 flex items-center justify-between">
                                                <h3 className="font-semibold flex items-center gap-2 text-lg">
                                                    <AlertCircle className="h-5 w-5 text-red-400" />
                                                    <span className="text-red-300">Unassigned Bookings</span>
                                                </h3>
                                                <span className="text-sm text-red-400 px-3 py-1 bg-red-500/10 rounded-full border border-red-500/20 font-bold">
                                                    {unassignedBookings.length} waiting
                                                </span>
                                            </div>
                                            <div className="divide-y divide-red-500/10">
                                                {unassignedBookings.map(b => (
                                                    <div key={b.id} className="flex flex-col px-6 py-4 hover:bg-red-500/[0.03] transition-colors group">
                                                        <div className="flex items-start gap-4">
                                                            <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                                                                b.serviceType === 'electrician' ? 'bg-yellow-500/15' :
                                                                b.serviceType === 'plumber' ? 'bg-blue-500/15' : 
                                                                b.serviceType === 'phone-hub' ? 'bg-purple-500/15' : 'bg-pink-500/15'
                                                            }`}>
                                                                {b.serviceType === 'electrician' ? <Zap className="h-5 w-5 text-yellow-400" /> :
                                                                    b.serviceType === 'plumber' ? <Wrench className="h-5 w-5 text-blue-400" /> :
                                                                    b.serviceType === 'phone-hub' ? <Smartphone className="h-5 w-5 text-purple-400" /> :
                                                                        <Scissors className="h-5 w-5 text-pink-400" />}
                                                            </div>
                                                            <div className="flex-1 min-w-0">
                                                                <div className="flex items-center gap-2 flex-wrap">
                                                                    <span className="font-mono text-sm text-gray-400">#{b.id.slice(0, 10)}</span>
                                                                    <span className="text-sm font-medium capitalize text-gray-100">{b.serviceType.replace("_", " ")}</span>
                                                                    <span className="text-[11px] px-2.5 py-0.5 rounded-full border font-bold bg-red-500/20 text-red-400 border-red-500/30">
                                                                        ⚠️ UNASSIGNED
                                                                    </span>
                                                                    {isCallRequest(b.preferredTimeSlots) && (
                                                                        <span className="text-[11px] px-2.5 py-0.5 rounded-full border font-bold bg-sky-500/20 text-sky-300 border-sky-500/30">
                                                                            📞 CALL REQUEST: call customer first
                                                                        </span>
                                                                    )}
                                                                </div>
                                                                {b.user && (
                                                                    <div className="flex items-center gap-2 mt-1 flex-wrap">
                                                                        <span className="text-sm text-gray-300 font-medium">{b.user.username}</span>
                                                                        {(b.userPhone || b.user.phone) && (
                                                                            <a href={`tel:${b.userPhone || b.user.phone}`}
                                                                                className="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full bg-green-500/15 text-green-400 border border-green-500/30">
                                                                                <Phone className="h-3 w-3" />
                                                                                {b.userPhone || b.user.phone}
                                                                            </a>
                                                                        )}
                                                                    </div>
                                                                )}
                                                                {(b.serviceOffering?.name || b.problem?.name) && (
                                                                    <p className="text-xs text-blue-400 mt-0.5">🔧 {b.serviceOffering?.name || b.problem?.name}</p>
                                                                )}
                                                                {b.userAddress && (
                                                                    <div className="flex items-start gap-1.5 mt-1 text-xs text-gray-400">
                                                                        <MapPin className="h-3.5 w-3.5 shrink-0 mt-0.5 text-gray-500" />
                                                                        <span className="break-words leading-relaxed">{b.userAddress}</span>
                                                                    </div>
                                                                )}
                                                                {b.notes && <p className="text-xs text-gray-600 mt-0.5 italic break-words">💬 {b.notes}</p>}
                                                            </div>
                                                            <div className="text-right shrink-0">
                                                                {b.estimatedCost && <p className="text-lg font-bold text-gray-100">₹{parseFloat(b.estimatedCost).toFixed(0)}</p>}
                                                                <p className="text-[11px] text-gray-500 mt-0.5">{timeAgo(b.createdAt)}</p>
                                                            </div>
                                                        </div>
                                                        {/* ASSIGN BUTTON */}
                                                        <div className="mt-3 pt-3 border-t border-red-500/10 flex items-center justify-end gap-2">
                                                            <Button
                                                                onClick={() => {
                                                                    setAssignBookingId(b.id);
                                                                    setAssignServiceType(b.serviceType);
                                                                }}
                                                                className="bg-gradient-to-r from-emerald-500 to-green-600 hover:from-emerald-600 hover:to-green-700 text-white border-0 gap-2 rounded-xl px-4 py-2 h-auto text-xs font-bold shadow-lg shadow-emerald-500/20"
                                                            >
                                                                <UserPlus className="h-4 w-4" />
                                                                Assign Provider
                                                            </Button>
                                                            <Button
                                                                variant="ghost"
                                                                size="icon"
                                                                className="h-9 w-9 text-red-500/60 hover:text-red-400 hover:bg-red-500/15 rounded-xl"
                                                                disabled={cancelBookingMutation.isPending}
                                                                onClick={() => cancelBookingMutation.mutate(b.id)}
                                                                title="Cancel Booking"
                                                            >
                                                                <XCircle className="h-4 w-4" />
                                                            </Button>
                                                        </div>
                                                    </div>
                                                ))}
                                            </div>
                                        </div>
                                    )}

                                    {/* Assigned Bookings */}
                                    <div className="rounded-3xl bg-[#111827] border border-white/5 overflow-hidden shadow-lg">
                                        <div className="px-6 py-5 border-b border-white/5 flex items-center justify-between">
                                            <h3 className="font-semibold flex items-center gap-2 text-lg">
                                                <CalendarCheck className="h-5 w-5 text-gray-400" /> All Bookings
                                            </h3>
                                            <span className="text-sm text-gray-500 px-3 py-1 bg-white/5 rounded-full">{assignedBookings.length} results</span>
                                        </div>
                                        <div className="divide-y divide-white/5">
                                            {assignedBookings.length === 0 ? (
                                                <p className="text-center text-gray-600 py-12">No bookings found</p>
                                            ) : assignedBookings.map(b => (
                                                <div key={b.id} className="flex flex-col px-6 py-4 hover:bg-white/[0.02] transition-colors group">
                                                    <div className="flex items-start gap-4">
                                                        <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${b.serviceType === 'electrician' ? 'bg-yellow-500/15' :
                                                            b.serviceType === 'plumber' ? 'bg-blue-500/15' : 
                                                            b.serviceType === 'phone-hub' ? 'bg-purple-500/15' : 'bg-pink-500/15'
                                                            }`}>
                                                            {b.serviceType === 'electrician' ? <Zap className="h-5 w-5 text-yellow-400" /> :
                                                                b.serviceType === 'plumber' ? <Wrench className="h-5 w-5 text-blue-400" /> :
                                                                b.serviceType === 'phone-hub' ? <Smartphone className="h-5 w-5 text-purple-400" /> :
                                                                    <Scissors className="h-5 w-5 text-pink-400" />}
                                                        </div>
                                                        <div className="flex-1 min-w-0">
                                                            <div className="flex items-center gap-2 flex-wrap">
                                                                <span className="font-mono text-sm text-gray-400">#{b.id.slice(0, 10)}</span>
                                                                <span className="text-sm font-medium capitalize text-gray-100">{b.serviceType.replace("_", " ")}</span>
                                                                <span className={`text-[11px] px-2.5 py-0.5 rounded-full border font-medium ${statusColor(b.status)}`}>
                                                                    {(b.status || 'pending').replace(/_/g, ' ')}
                                                                </span>
                                                                {b.paymentMethod === 'cod' && (
                                                                    <span className="text-[10px] px-2 py-0.5 rounded bg-orange-500/20 text-orange-400 border border-orange-500/30 font-bold uppercase tracking-wider">
                                                                        COD
                                                                    </span>
                                                                )}
                                                                {b.paymentMethod === 'online' && (
                                                                    <span className="text-[10px] px-2 py-0.5 rounded bg-blue-500/20 text-blue-400 border border-blue-500/30 font-bold uppercase tracking-wider">
                                                                        PAID Online
                                                                    </span>
                                                                )}
                                                            </div>
                                                            {/* Customer Name & Phone */}
                                                            {b.user && (
                                                                <div className="flex items-center gap-2 mt-1 flex-wrap">
                                                                    <span className="text-sm text-gray-300 font-medium">{b.user.username}</span>
                                                                    {(b.user.phone || b.userPhone) && (
                                                                        <a
                                                                            href={`tel:${b.user.phone || b.userPhone}`}
                                                                            className="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full bg-green-500/15 text-green-400 border border-green-500/30 hover:bg-green-500/25 active:bg-green-500/35 transition-colors"
                                                                        >
                                                                            <Phone className="h-3 w-3" />
                                                                            {b.user.phone || b.userPhone}
                                                                        </a>
                                                                    )}
                                                                </div>
                                                            )}
                                                            {!b.user && b.userPhone && (
                                                                <a
                                                                    href={`tel:${b.userPhone}`}
                                                                    className="inline-flex items-center gap-1.5 mt-1 text-sm text-green-400 font-medium hover:text-green-300 active:text-green-200 transition-colors"
                                                                >
                                                                    <Phone className="h-3.5 w-3.5" />
                                                                    {b.userPhone}
                                                                </a>
                                                            )}
                                                            {/* Service Name */}
                                                            {(b.serviceOffering?.name || b.problem?.name) && (
                                                                <p className="text-xs text-blue-400 mt-0.5">🔧 {b.serviceOffering?.name || b.problem?.name}</p>
                                                            )}
                                                            {/* Provider Name + Reassign */}
                                                            {b.provider && (
                                                                <div className="flex items-center gap-2 mt-0.5">
                                                                    <p className="text-xs text-purple-400">🏪 {b.provider.businessName}</p>
                                                                    {b.status && !['cancelled', 'completed'].includes(b.status) && (
                                                                        <button
                                                                            onClick={() => {
                                                                                setAssignBookingId(b.id);
                                                                                setAssignServiceType(b.serviceType);
                                                                            }}
                                                                            className="text-[10px] px-2 py-0.5 rounded bg-violet-500/20 text-violet-400 border border-violet-500/30 hover:bg-violet-500/30 transition-colors font-medium"
                                                                        >
                                                                            Reassign
                                                                        </button>
                                                                    )}
                                                                </div>
                                                            )}
                                                            {/* Address */}
                                                            {b.userAddress && (
                                                                <a
                                                                    href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(b.userAddress)}`}
                                                                    target="_blank"
                                                                    rel="noopener noreferrer"
                                                                    className="flex items-start gap-1.5 mt-1 text-xs text-gray-400 hover:text-blue-400 active:text-blue-300 transition-colors group/addr"
                                                                >
                                                                    <MapPin className="h-3.5 w-3.5 shrink-0 mt-0.5 text-gray-500 group-hover/addr:text-blue-400" />
                                                                    <span className="break-words leading-relaxed">{b.userAddress}</span>
                                                                    <Navigation className="h-3 w-3 shrink-0 mt-0.5 opacity-0 group-hover/addr:opacity-100 transition-opacity" />
                                                                </a>
                                                            )}
                                                            {/* Notes */}
                                                            {b.notes && <p className="text-xs text-gray-600 mt-0.5 italic break-words">💬 {b.notes}</p>}
                                                        </div>
                                                        <div className="text-right shrink-0 flex items-center gap-3">
                                                            <div>
                                                                {b.invoice && b.status !== 'cancelled' && <BookingBill invoice={b.invoice} />}
                                                                {!b.invoice && b.estimatedCost && <p className="text-lg font-bold text-gray-100">₹{parseFloat(b.estimatedCost).toFixed(0)}</p>}
                                                                {!b.invoice && b.serviceOffering?.price && !b.estimatedCost && <p className="text-lg font-bold text-gray-100">₹{parseFloat(b.serviceOffering.price).toFixed(0)}</p>}
                                                                <p className="text-[11px] text-gray-500 mt-0.5">{timeAgo(b.createdAt)}</p>
                                                            </div>
                                                            {/* Cancel Booking Button — only for active bookings */}
                                                            {b.status && !['cancelled', 'completed'].includes(b.status) && (
                                                                <AlertDialog>
                                                                    <AlertDialogTrigger asChild>
                                                                        <Button
                                                                            variant="ghost"
                                                                            size="icon"
                                                                            className="h-9 w-9 text-red-500/60 hover:text-red-400 hover:bg-red-500/15 rounded-xl opacity-0 group-hover:opacity-100 transition-all"
                                                                            disabled={cancelBookingMutation.isPending}
                                                                            title="Cancel Booking"
                                                                        >
                                                                            {cancelBookingMutation.isPending ? (
                                                                                <Loader2 className="h-4 w-4 animate-spin" />
                                                                            ) : (
                                                                                <XCircle className="h-4 w-4" />
                                                                            )}
                                                                        </Button>
                                                                    </AlertDialogTrigger>
                                                                    <AlertDialogContent className="bg-[#111827] border-white/10 text-white">
                                                                        <AlertDialogHeader>
                                                                            <AlertDialogTitle>Cancel this booking?</AlertDialogTitle>
                                                                            <AlertDialogDescription className="text-gray-400">
                                                                                This will mark the booking as <span className="text-red-400 font-semibold">cancelled</span>. The service provider will no longer see it as an active booking. This cannot be undone.
                                                                            </AlertDialogDescription>
                                                                        </AlertDialogHeader>
                                                                        <AlertDialogFooter>
                                                                            <AlertDialogCancel className="bg-white/5 hover:bg-white/10 text-white border-0">Keep Booking</AlertDialogCancel>
                                                                            <AlertDialogAction
                                                                                onClick={() => cancelBookingMutation.mutate(b.id)}
                                                                                className="bg-red-600 hover:bg-red-700 text-white border-0"
                                                                            >
                                                                                Yes, Cancel Booking
                                                                            </AlertDialogAction>
                                                                        </AlertDialogFooter>
                                                                    </AlertDialogContent>
                                                                </AlertDialog>
                                                            )}
                                                        </div>
                                                    </div>
                                                    
                                                    {/* ─── Admin Booking Status Controls ─── */}
                                                    {b.status && !['cancelled', 'completed'].includes(b.status) && (() => {
                                                        const statusFlow = ['pending', 'accepted', 'in_progress', 'completed'];
                                                        // Work already done and waiting for the bill or its payment: only "completed" is left.
                                                        const currentIdx = ['awaiting_billing', 'pending_payment'].includes(b.status) ? 2 : statusFlow.indexOf(b.status || 'pending');
                                                        const nextStatuses = statusFlow.slice(Math.max(currentIdx + 1, 1)); // start from 'accepted' minimum

                                                        const statusButtons: { status: string; label: string; icon: React.ReactNode; color: string }[] = [
                                                            { status: 'accepted', label: 'Accept', icon: <CheckCircle className="h-3.5 w-3.5" />, color: 'bg-blue-500/15 text-blue-400 border-blue-500/30 hover:bg-blue-500/25' },
                                                            { status: 'in_progress', label: 'Start Job', icon: <Wrench className="h-3.5 w-3.5" />, color: 'bg-violet-500/15 text-violet-400 border-violet-500/30 hover:bg-violet-500/25' },
                                                            { status: 'completed', label: 'Mark Completed', icon: <CheckCircle className="h-3.5 w-3.5" />, color: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30 hover:bg-emerald-500/25' },
                                                        ];

                                                        const availableButtons = statusButtons.filter(sb => nextStatuses.includes(sb.status));

                                                        const bill = b.invoice ? { id: b.invoice.id, total: b.invoice.totalAmount, paymentStatus: b.invoice.paymentStatus, serviceCharge: b.invoice.serviceCharge, spareParts: b.invoice.sparePartsDetails || [] } : null;
                                                        const service = b.problem?.name || `${b.serviceType} work`;

                                                        if (availableButtons.length === 0) return null;

                                                        return (
                                                            <div className="mt-3 pt-3 border-t border-white/5 flex flex-wrap items-center justify-end gap-2">
                                                                {availableButtons.map((btn) => (
                                                                    <Button
                                                                        key={btn.status}
                                                                        variant="ghost"
                                                                        size="sm"
                                                                        onClick={() => updateBookingStatusMutation.mutate({ id: b.id, status: btn.status })}
                                                                        disabled={updateBookingStatusMutation.isPending}
                                                                        className={`border rounded-lg px-3 py-1.5 h-auto text-xs font-semibold gap-1.5 ${btn.color}`}
                                                                    >
                                                                        {updateBookingStatusMutation.isPending && updateBookingStatusMutation.variables?.id === b.id && updateBookingStatusMutation.variables?.status === btn.status ? (
                                                                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                                                        ) : (
                                                                            btn.icon
                                                                        )}
                                                                        {btn.label}
                                                                    </Button>
                                                                ))}
                                                                {/* The bill can be made before the work, and changed until it is paid. */}
                                                                {!isBillPaid(bill) && (
                                                                    <Button
                                                                        variant="ghost"
                                                                        size="sm"
                                                                        data-testid={`create-bill-${b.id}`}
                                                                        onClick={() => b.provider ? setBillBookingId(b.id) : toast({ title: "Assign a technician first", description: "Then you can make the bill.", variant: "destructive" })}
                                                                        className="border rounded-lg px-3 py-1.5 h-auto text-xs font-semibold gap-1.5 bg-amber-500/15 text-amber-300 border-amber-500/30 hover:bg-amber-500/25 hover:text-amber-200"
                                                                    >
                                                                        <ReceiptText className="h-3.5 w-3.5" />
                                                                        {bill ? "Edit Bill / Payment" : "Create Bill"}
                                                                    </Button>
                                                                )}
                                                                {bill && <SendBillOnWhatsApp bill={bill} phone={b.userPhone || b.user?.phone} service={service} className="px-3 py-1.5 text-xs" />}
                                                                {billBookingId === b.id && (
                                                                    <BookingBillDialog
                                                                        title={bill ? "Edit bill" : "Create bill"}
                                                                        subtitle={`${service} · ${b.user?.username || "Customer"}`}
                                                                        note={["awaiting_billing", "pending_payment"].includes(b.status) ? undefined : "The customer can see and pay this bill now. The job stays open until you tap Mark Completed."}
                                                                        bill={bill}
                                                                        estimatedCost={b.estimatedCost || b.serviceOffering?.price}
                                                                        saveTo={`/bookings/${b.id}/bill`}
                                                                        onSaved={() => queryClient.invalidateQueries({ queryKey: ["/api/admin/bookings"] })}
                                                                        onClose={() => setBillBookingId(null)}
                                                                    />
                                                                )}
                                                            </div>
                                                        );
                                                    })()}

                                                    {/* ─── Print Bill (after the job is billed / completed) ─── */}
                                                    {(b.status === 'pending_payment' || b.status === 'completed' || (b.status !== 'cancelled' && isBillPaid(b.invoice))) && (
                                                        <div className="mt-3 pt-3 border-t border-white/5 flex items-center justify-between gap-3 flex-wrap">
                                                            <span className="text-xs text-gray-400 flex items-center gap-2">
                                                                <ReceiptText className="h-4 w-4 text-blue-400" />
                                                                {b.status === 'completed' ? 'Job completed: print the customer bill' : isBillPaid(b.invoice) ? 'Bill paid: print it for the customer' : 'Final bill created: print it for the customer'}
                                                            </span>
                                                            <PrintOrderBillButton
                                                                orderType="booking"
                                                                orderId={b.id}
                                                                size="sm"
                                                                className="bg-blue-600 hover:bg-blue-700 text-white rounded-lg h-8 text-xs font-semibold"
                                                            />
                                                        </div>
                                                    )}

                                                    {/* ─── Admin Confirm Payment Button (for QR payments) ─── */}
                                                    {!['cancelled', 'completed'].includes(b.status || '') && b.invoice && b.invoice.paymentStatus === 'awaiting_confirmation' && (
                                                        <div className="mt-3 pt-3 border-t border-white/5">
                                                            <div className="flex items-center gap-2 mb-2">
                                                                <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-yellow-500/20 text-yellow-400 border border-yellow-500/30 font-bold uppercase tracking-wider animate-pulse">
                                                                    ⏳ Payment Awaiting Confirmation
                                                                </span>
                                                                <span className="text-sm font-bold text-gray-200">₹{parseFloat(b.invoice.totalAmount).toFixed(0)}</span>
                                                            </div>
                                                            <Button
                                                                size="sm"
                                                                onClick={() => {
                                                                    if (confirm(`Confirm payment of ₹${parseFloat(b.invoice!.totalAmount).toFixed(0)} for booking #${b.id.slice(0, 8)}?`)) {
                                                                        confirmPaymentMutation.mutate(b.invoice!.id);
                                                                    }
                                                                }}
                                                                disabled={confirmPaymentMutation.isPending}
                                                                className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-lg py-2 text-sm gap-2"
                                                            >
                                                                {confirmPaymentMutation.isPending ? (
                                                                    <Loader2 className="h-4 w-4 animate-spin" />
                                                                ) : (
                                                                    <CheckCircle className="h-4 w-4" />
                                                                )}
                                                                Confirm Payment ✅
                                                            </Button>
                                                        </div>
                                                    )}
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                </>
                            );
                        })()}

                        {/* ═══ ASSIGN PROVIDER DIALOG ═══ */}
                        <Dialog open={!!assignBookingId} onOpenChange={(open) => { if (!open) { setAssignBookingId(null); setAssignServiceType(""); } }}>
                            <DialogContent className="bg-[#111827] border-white/10 text-white sm:max-w-lg max-h-[80vh] overflow-y-auto">
                                <DialogHeader>
                                    <DialogTitle className="flex items-center gap-2">
                                        <UserPlus className="h-5 w-5 text-emerald-400" />
                                        Assign Service Provider
                                    </DialogTitle>
                                    <p className="text-sm text-gray-400 mt-1">
                                        Select any electrician or plumber to assign this {assignServiceType} job to.
                                    </p>
                                </DialogHeader>
                                <div className="space-y-3 mt-4">
                                    {isLoadingAssignableProviders ? (
                                        <div className="flex justify-center py-8">
                                            <Loader2 className="h-6 w-6 animate-spin text-gray-400" />
                                        </div>
                                    ) : !Array.isArray(assignableProviders) || assignableProviders.length === 0 ? (
                                        <div className="text-center py-8">
                                            <p className="text-gray-500">No registered electricians or plumbers found.</p>
                                            <p className="text-xs text-gray-600 mt-1">Create one from the Providers tab.</p>
                                        </div>
                                    ) : (
                                        assignableProviders.map((prov: any) => (
                                            <div
                                                key={prov.id}
                                                className="flex items-center justify-between gap-3 p-3 rounded-xl border border-white/5 bg-white/[0.02] hover:bg-white/[0.05] transition-colors"
                                            >
                                                <div className="flex-1 min-w-0">
                                                    <div className="flex items-center gap-2 flex-wrap">
                                                        <span className="font-medium text-sm text-gray-100">{prov.businessName}</span>
                                                        {prov.categorySlug && (
                                                            <span className={`text-[10px] px-1.5 py-0.5 rounded font-bold ${
                                                                prov.categorySlug === 'electrician'
                                                                    ? 'bg-yellow-500/20 text-yellow-400 border border-yellow-500/30'
                                                                    : 'bg-blue-500/20 text-blue-400 border border-blue-500/30'
                                                            }`}>
                                                                {prov.categorySlug === 'electrician' ? '⚡ Electrician' : '🔧 Plumber'}
                                                            </span>
                                                        )}
                                                        {prov.isVerified && (
                                                            <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                                                        )}
                                                        {!prov.isAvailable && (
                                                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-red-500/20 text-red-400 border border-red-500/30 font-bold">
                                                                OFFLINE
                                                            </span>
                                                        )}
                                                    </div>
                                                    <div className="flex items-center gap-3 mt-0.5 text-xs text-gray-500">
                                                        {prov.rating && (
                                                            <span className="flex items-center gap-0.5">
                                                                <Star className="h-3 w-3 text-yellow-400 fill-yellow-400" />
                                                                {parseFloat(prov.rating).toFixed(1)}
                                                            </span>
                                                        )}
                                                        {prov.experience && <span>{prov.experience} yrs exp</span>}
                                                        {prov.phone && (
                                                            <a href={`tel:${prov.phone}`} className="text-green-400 hover:text-green-300">
                                                                <Phone className="h-3 w-3 inline mr-0.5" />{prov.phone}
                                                            </a>
                                                        )}
                                                    </div>
                                                    {prov.address && (
                                                        <p className="text-[11px] text-gray-600 mt-0.5 truncate">
                                                            <MapPin className="h-3 w-3 inline mr-0.5" />{prov.address}
                                                        </p>
                                                    )}
                                                </div>
                                                <Button
                                                    onClick={() => {
                                                        if (assignBookingId) {
                                                            assignBookingMutation.mutate({ bookingId: assignBookingId, providerId: prov.id });
                                                        }
                                                    }}
                                                    disabled={assignBookingMutation.isPending}
                                                    className="bg-gradient-to-r from-emerald-500 to-green-600 hover:from-emerald-600 hover:to-green-700 text-white border-0 rounded-xl px-4 py-2 h-auto text-xs font-bold shadow-lg shadow-emerald-500/20 shrink-0"
                                                >
                                                    {assignBookingMutation.isPending ? (
                                                        <Loader2 className="h-4 w-4 animate-spin" />
                                                    ) : (
                                                        <>Give Job</>  
                                                    )}
                                                </Button>
                                            </div>
                                        ))
                                    )}
                                </div>
                            </DialogContent>
                        </Dialog>
                    </div>
                )}

                {/* ═══ PROVIDERS TAB ═══ */}
                {activeTab === "providers" && (
                    <div className="max-w-5xl mx-auto space-y-4">
                    <div className="flex items-center justify-between px-2">
                            <h3 className="font-semibold flex items-center gap-2 text-lg">
                                <Store className="h-5 w-5 text-gray-400" /> All Providers
                            </h3>
                            <div className="flex items-center gap-3">
                                <span className="text-sm text-gray-500 px-3 py-1 bg-white/5 rounded-full">{filteredProviders?.length || 0} results</span>
                                <Button
                                    onClick={() => setShowCreateProvider(!showCreateProvider)}
                                    className="bg-gradient-to-r from-emerald-500 to-green-600 hover:from-emerald-600 hover:to-green-700 text-white border-0 gap-2 rounded-xl px-4 py-2 h-auto text-sm font-semibold shadow-lg shadow-emerald-500/20"
                                >
                                    <UserPlus className="h-4 w-4" />
                                    {showCreateProvider ? "Hide Form" : "Create Provider"}
                                </Button>
                            </div>
                        </div>

                        {/* ─── Create Provider Form ─── */}
                        {showCreateProvider && (
                            <div className="rounded-2xl bg-[#111827] border border-emerald-500/20 p-6 space-y-5">
                                <div className="flex items-center gap-3 mb-2">
                                    <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-emerald-500 to-green-600 flex items-center justify-center">
                                        <UserPlus className="h-5 w-5 text-white" />
                                    </div>
                                    <div>
                                        <h4 className="text-base font-bold">Create Provider Account</h4>
                                        <p className="text-xs text-gray-500">This creates a login account + provider profile</p>
                                    </div>
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                    <div>
                                        <label className="text-xs font-medium text-gray-400 mb-1.5 block">Phone Number *</label>
                                        <Input
                                            placeholder="9876543210"
                                            value={cpPhone}
                                            onChange={(e) => setCpPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                                            maxLength={10}
                                            inputMode="numeric"
                                            className="bg-white/[0.03] border-white/10 text-white placeholder-gray-600"
                                        />
                                    </div>
                                    <div>
                                        <label className="text-xs font-medium text-gray-400 mb-1.5 block">Email *</label>
                                        <Input
                                            type="email"
                                            placeholder="provider@email.com"
                                            value={cpEmail}
                                            onChange={(e) => setCpEmail(e.target.value)}
                                            className="bg-white/[0.03] border-white/10 text-white placeholder-gray-600"
                                        />
                                    </div>
                                    <div>
                                        <label className="text-xs font-medium text-gray-400 mb-1.5 block">Password *</label>
                                        <div className="relative">
                                            <Input
                                                type={cpShowPassword ? "text" : "password"}
                                                placeholder="Set a password"
                                                value={cpPassword}
                                                onChange={(e) => setCpPassword(e.target.value)}
                                                className="bg-white/[0.03] border-white/10 text-white placeholder-gray-600 pr-10"
                                            />
                                            <button
                                                type="button"
                                                onClick={() => setCpShowPassword(!cpShowPassword)}
                                                className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-500 hover:text-gray-300"
                                            >
                                                {cpShowPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                                            </button>
                                        </div>
                                    </div>
                                    <div>
                                        <label className="text-xs font-medium text-gray-400 mb-1.5 block">Business Name *</label>
                                        <Input
                                            placeholder="e.g. Krishna Restaurant"
                                            value={cpBusinessName}
                                            onChange={(e) => setCpBusinessName(e.target.value)}
                                            className="bg-white/[0.03] border-white/10 text-white placeholder-gray-600"
                                        />
                                    </div>
                                    <div>
                                        <label className="text-xs font-medium text-gray-400 mb-1.5 block">Category *</label>
                                        <Select value={cpCategoryId} onValueChange={setCpCategoryId}>
                                            <SelectTrigger className="bg-white/[0.03] border-white/10 text-white">
                                                <SelectValue placeholder="Select category" />
                                            </SelectTrigger>
                                            <SelectContent className="bg-[#1a2035] border-white/10 text-white">
                                                {serviceCategories?.map((cat: any) => (
                                                    <SelectItem key={cat.id} value={cat.id}>{cat.name}</SelectItem>
                                                ))}
                                            </SelectContent>
                                        </Select>
                                    </div>
                                    <div>
                                        <label className="text-xs font-medium text-gray-400 mb-1.5 block">Address *</label>
                                        <Input
                                            placeholder="Business address"
                                            value={cpAddress}
                                            onChange={(e) => setCpAddress(e.target.value)}
                                            className="bg-white/[0.03] border-white/10 text-white placeholder-gray-600"
                                        />
                                    </div>
                                </div>
                                <Button
                                    onClick={() => createProviderMutation.mutate({
                                        phone: cpPhone,
                                        email: cpEmail,
                                        password: cpPassword,
                                        businessName: cpBusinessName,
                                        categoryId: cpCategoryId,
                                        address: cpAddress,
                                    })}
                                    disabled={!cpPhone || !cpEmail || !cpPassword || !cpBusinessName || !cpCategoryId || !cpAddress || createProviderMutation.isPending}
                                    className="w-full sm:w-auto bg-gradient-to-r from-emerald-500 to-green-600 hover:from-emerald-600 hover:to-green-700 text-white border-0 gap-2 rounded-xl px-6 py-2.5 h-auto text-sm font-semibold shadow-lg shadow-emerald-500/20"
                                >
                                    {createProviderMutation.isPending ? (
                                        <><Loader2 className="h-4 w-4 animate-spin" /> Creating...</>
                                    ) : (
                                        <><UserPlus className="h-4 w-4" /> Create Provider Account</>
                                    )}
                                </Button>
                            </div>
                        )}
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            {!filteredProviders || filteredProviders.length === 0 ? (
                                <p className="col-span-full text-center text-gray-600 py-12">No providers found</p>
                            ) : filteredProviders.map(p => (
                                <div key={p.id} className="bg-[#111827] border border-white/5 rounded-2xl p-5 hover:bg-white/[0.02] hover:border-white/10 transition-all group relative tracking-wide">
                                    <div className="flex items-start justify-between mb-4">
                                        <div className="flex items-center gap-4">
                                            <div className={`w-12 h-12 rounded-xl flex items-center justify-center text-white font-bold text-xl shrink-0 ${p.isAvailable ? 'bg-gradient-to-br from-green-500 to-emerald-600 shadow-md shadow-emerald-500/20' : 'bg-gray-700'
                                                }`}>
                                                {p.businessName.charAt(0).toUpperCase()}
                                            </div>
                                            <div>
                                                <h4 className="font-semibold text-base text-gray-100">{p.businessName}</h4>
                                                <div className="flex flex-wrap items-center gap-2 mt-1">
                                                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-white/5 text-gray-400 border border-white/10">{p.categoryName}</span>
                                                    {p.isVerified && (
                                                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-blue-500/15 text-blue-400 border border-blue-500/30 flex items-center gap-1">
                                                            <ShieldCheck className="h-2.5 w-2.5" /> Verified
                                                        </span>
                                                    )}
                                                    <ProviderLocationDialog provider={p} />
                                                    <ProviderPhoneDialog provider={p} />
                                                </div>
                                            </div>
                                        </div>
                                        <div className="text-right shrink-0 flex items-center gap-3">
                                            <div>
                                                <p className="text-sm font-medium text-gray-200 flex items-center justify-end gap-1">
                                                    <Star className="h-3 w-3 text-yellow-500 fill-current" /> {p.rating ? parseFloat(p.rating).toFixed(1) : "New"}
                                                </p>
                                                <p className="text-[10px] text-gray-500 mt-0.5">{p.reviewCount || 0} reviews</p>
                                            </div>
                                            <AlertDialog>
                                                <AlertDialogTrigger asChild>
                                                    <Button variant="ghost" size="icon" className="h-9 w-9 text-red-500/70 hover:text-red-400 hover:bg-red-500/20 rounded-xl opacity-0 group-hover:opacity-100 transition-all focus:opacity-100 xl:translate-x-2 group-hover:translate-x-0">
                                                        <Trash2 className="h-4 w-4" />
                                                    </Button>
                                                </AlertDialogTrigger>
                                                <AlertDialogContent className="bg-[#111827] border-white/10 text-white">
                                                    <AlertDialogHeader>
                                                        <AlertDialogTitle>Are you absolutely sure?</AlertDialogTitle>
                                                        <AlertDialogDescription className="text-gray-400">
                                                            This action cannot be undone. This will permanently delete the provider profile and their login account entirely.
                                                        </AlertDialogDescription>
                                                    </AlertDialogHeader>
                                                    <AlertDialogFooter>
                                                        <AlertDialogCancel className="bg-white/5 hover:bg-white/10 text-white border-0 mt-2 sm:mt-0">Cancel</AlertDialogCancel>
                                                        <AlertDialogAction onClick={() => deleteUserMutation.mutate(p.userId)} className="bg-red-600 hover:bg-red-700 text-white border-0">
                                                            Delete Provider
                                                        </AlertDialogAction>
                                                    </AlertDialogFooter>
                                                </AlertDialogContent>
                                            </AlertDialog>
                                        </div>
                                    </div>
                                    <div className="bg-black/20 p-3 rounded-xl min-w-0 border border-white/[0.02]">
                                        <a
                                            href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(p.address)}`}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="flex items-start gap-2 text-sm text-gray-400 hover:text-blue-400 active:text-blue-300 transition-colors group/addr"
                                        >
                                            <MapPin className="h-4 w-4 shrink-0 mt-0.5 text-gray-500 group-hover/addr:text-blue-400" />
                                            <span className="break-words leading-relaxed flex-1">{p.address}</span>
                                            <Navigation className="h-3.5 w-3.5 shrink-0 mt-0.5 opacity-60 group-hover/addr:opacity-100 text-blue-400" />
                                        </a>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                )}

                {/* ═══ USERS TAB ═══ */}
                {activeTab === "users" && (
                    <div className="max-w-5xl mx-auto space-y-4">
                        <div className="flex items-center justify-between px-2">
                            <h3 className="font-semibold flex items-center gap-2 text-lg">
                                <Users className="h-5 w-5 text-gray-400" /> All Users
                            </h3>
                            <span className="text-sm text-gray-500 px-3 py-1 bg-white/5 rounded-full">{filteredUsers?.length || 0} results</span>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            {!filteredUsers || filteredUsers.length === 0 ? (
                                <p className="col-span-full text-center text-gray-600 py-12">No users found</p>
                            ) : filteredUsers.map(u => (
                                <div key={u.id} className="bg-[#111827] border border-white/5 rounded-2xl p-5 hover:bg-white/[0.02] hover:border-white/10 transition-colors relative group">
                                    <div className="flex items-start justify-between mb-4">
                                        <div className="flex items-center gap-4">
                                            <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-blue-500/20 to-indigo-500/20 border border-blue-500/20 flex items-center justify-center text-blue-300 font-bold text-xl shrink-0 shadow-sm">
                                                {(u.role === 'provider' && u.businessName ? u.businessName.charAt(0) : u.username.charAt(0)).toUpperCase()}
                                            </div>
                                            <div>
                                                <h4 className="font-semibold text-base text-gray-100">
                                                    {u.role === 'provider' && u.businessName ? u.businessName : u.username}
                                                </h4>
                                                <div className="flex items-center gap-2 mt-1">
                                                    <span className={`text-[10px] px-2 py-0.5 rounded-full border ${u.role === 'admin' ? 'bg-amber-500/15 text-amber-400 border-amber-500/30' :
                                                        u.role === 'provider' ? 'bg-purple-500/15 text-purple-400 border-purple-500/30' :
                                                            'bg-white/5 text-gray-400 border-white/10'
                                                        }`}>
                                                        {u.role || 'customer'}
                                                    </span>
                                                    <span className="text-[10px] text-gray-500">{timeAgo(u.createdAt)}</span>
                                                </div>
                                            </div>
                                        </div>

                                        <AlertDialog>
                                            <AlertDialogTrigger asChild>
                                                <Button variant="ghost" size="icon" className="h-10 w-10 text-red-500/70 hover:text-red-400 hover:bg-red-500/20 rounded-xl opacity-0 flex-shrink-0 group-hover:opacity-100 transition-all focus:opacity-100 xl:translate-x-2 group-hover:translate-x-0">
                                                    <Trash2 className="h-5 w-5" />
                                                </Button>
                                            </AlertDialogTrigger>
                                            <AlertDialogContent className="bg-[#111827] border-white/10 text-white">
                                                <AlertDialogHeader>
                                                    <AlertDialogTitle>Are you absolutely sure?</AlertDialogTitle>
                                                    <AlertDialogDescription className="text-gray-400">
                                                        This action cannot be undone. This will permanently delete the user account entirely, including their provider profile if applicable.
                                                    </AlertDialogDescription>
                                                </AlertDialogHeader>
                                                <AlertDialogFooter>
                                                    <AlertDialogCancel className="bg-white/5 hover:bg-white/10 text-white border-0 mt-2 sm:mt-0">Cancel</AlertDialogCancel>
                                                    <AlertDialogAction onClick={() => deleteUserMutation.mutate(u.id)} className="bg-red-600 hover:bg-red-700 text-white border-0">
                                                        Delete User
                                                    </AlertDialogAction>
                                                </AlertDialogFooter>
                                            </AlertDialogContent>
                                        </AlertDialog>
                                    </div>
                                    <div className="bg-black/20 p-3 rounded-xl flex flex-col gap-2 min-w-0 border border-white/[0.02]">
                                        <p className="text-sm text-gray-400 break-words">
                                            <span className="font-medium text-gray-500">Email:</span> {u.email}
                                        </p>
                                        {(u.phone || (u.role === 'provider' && u.username)) && (
                                            <div className="flex items-center gap-3 flex-wrap">
                                                {u.phone && (
                                                    <a
                                                        href={`tel:${u.phone}`}
                                                        className="inline-flex items-center gap-1.5 text-sm px-2.5 py-1 rounded-full bg-green-500/15 text-green-400 border border-green-500/30 hover:bg-green-500/25 active:bg-green-500/35 transition-colors"
                                                    >
                                                        <Phone className="h-3.5 w-3.5" />
                                                        {u.phone}
                                                    </a>
                                                )}
                                                {u.role === 'provider' && u.username && (
                                                    <span className="text-sm text-gray-400"><span className="font-medium text-gray-500">User:</span> @{u.username}</span>
                                                )}
                                            </div>
                                        )}
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                )}

                {/* ═══ BROADCAST TAB ═══ */}
                {activeTab === "broadcast" && (
                    <div className="max-w-2xl mx-auto">
                        <div className="rounded-2xl bg-[#111827] border border-white/5 p-6 sm:p-8">
                            <div className="flex items-center gap-3 mb-8">
                                <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-blue-500 to-purple-600 flex items-center justify-center">
                                    <Bell className="h-6 w-6 text-white" />
                                </div>
                                <div>
                                    <h3 className="text-lg font-bold">Broadcast Notification</h3>
                                    <p className="text-xs text-gray-500">Send push notification to your users</p>
                                </div>
                            </div>

                            <div className="space-y-6">
                                {/* Audience */}
                                <div>
                                    <label className="text-sm font-medium text-gray-300 mb-2 block">Target Audience</label>
                                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                                        {[
                                            { id: 'everyone', icon: '🌐', label: 'Everyone' },
                                            { id: 'customers', icon: '👤', label: 'Customers' },
                                            { id: 'providers', icon: '🏪', label: 'Providers' },
                                            { id: 'restaurants', icon: '🍽️', label: 'Restaurants' },
                                            { id: 'street_food', icon: '🌮', label: 'Street Food' },
                                        ].map(a => (
                                            <button
                                                key={a.id}
                                                onClick={() => setBroadcastAudience(a.id)}
                                                className={`flex items-center gap-2 px-4 py-3 rounded-xl border text-sm transition-all ${broadcastAudience === a.id
                                                    ? 'bg-blue-500/15 border-blue-500/50 text-blue-400'
                                                    : 'bg-white/[0.02] border-white/5 text-gray-400 hover:border-white/20'
                                                    }`}
                                            >
                                                <span>{a.icon}</span> {a.label}
                                            </button>
                                        ))}
                                    </div>
                                </div>

                                {/* Title */}
                                <div>
                                    <label className="text-sm font-medium text-gray-300 mb-2 block">Title</label>
                                    <input
                                        placeholder="e.g. 🎉 Big Sale Today!"
                                        value={broadcastTitle}
                                        onChange={(e) => setBroadcastTitle(e.target.value)}
                                        className="w-full px-4 py-3 rounded-xl bg-white/[0.03] border border-white/10 text-sm text-white placeholder-gray-600 focus:outline-none focus:border-blue-500/50 transition-colors"
                                    />
                                </div>

                                {/* Message */}
                                <div>
                                    <label className="text-sm font-medium text-gray-300 mb-2 block">Message</label>
                                    <textarea
                                        placeholder="Write your message..."
                                        value={broadcastMessage}
                                        onChange={(e) => setBroadcastMessage(e.target.value)}
                                        rows={4}
                                        className="w-full px-4 py-3 rounded-xl bg-white/[0.03] border border-white/10 text-sm text-white placeholder-gray-600 focus:outline-none focus:border-blue-500/50 transition-colors resize-none"
                                    />
                                </div>

                                {/* Page opened on tap */}
                                <div>
                                    <label className="text-sm font-medium text-gray-300 mb-2 block">When tapped, open</label>
                                    <div className="flex flex-wrap gap-2">
                                        {[
                                            { path: "/", label: "Home", image: null },
                                            { path: "/?open=shirur-ordering", label: "What Shirur is Ordering 🔥", image: null },
                                            ...COMBO_OFFERS.map((o) => ({ path: `/?offer=${o.slug}`, label: `${o.title} offer 🍔`, image: `https://shirur-express.onrender.com${o.image}` })),
                                        ].map((option) => (
                                            <button
                                                key={option.path}
                                                type="button"
                                                onClick={() => { setBroadcastOpens(option.path); setBroadcastImage(option.image); setBroadcastLink(""); }}
                                                className={`px-4 py-3 rounded-xl border text-sm transition-all ${broadcastOpens === option.path
                                                    ? 'bg-blue-500/10 border-blue-500/30 text-blue-400'
                                                    : 'bg-white/[0.02] border-white/5 text-gray-400 hover:bg-white/[0.04]'
                                                    }`}
                                            >
                                                {option.label}
                                            </button>
                                        ))}
                                    </div>
                                    <input
                                        type="text"
                                        value={broadcastLink}
                                        onChange={(e) => setBroadcastLink(e.target.value)}
                                        placeholder="Or paste a dish link (Share → Copy link) to open its Add to cart popup"
                                        className="mt-2 w-full px-4 py-3 rounded-xl bg-white/[0.03] border border-white/10 text-sm text-white placeholder-gray-600 focus:outline-none focus:border-blue-500/50"
                                    />
                                    {broadcastLink.trim() && (
                                        <p className={`mt-1 text-xs ${broadcastLinkPath ? "text-emerald-400" : "text-red-400"}`}>
                                            {broadcastLinkPath ? `Opens: ${broadcastLinkPath}` : "Not a Shirur Express link"}
                                        </p>
                                    )}
                                </div>

                                {/* Preview */}
                                {broadcastTitle && (
                                    <div className="rounded-xl bg-black/30 border border-white/5 p-4">
                                        <p className="text-[10px] text-gray-600 uppercase tracking-widest mb-3">Notification Preview</p>
                                        <div className="flex items-start gap-3 bg-white/[0.03] rounded-lg p-3">
                                            <div className="w-10 h-10 rounded-lg bg-gradient-to-br from-blue-500 to-purple-600 flex items-center justify-center shrink-0">
                                                <Bell className="h-5 w-5 text-white" />
                                            </div>
                                            <div>
                                                <p className="text-sm font-semibold">{broadcastTitle}</p>
                                                <p className="text-xs text-gray-400 mt-0.5">{broadcastMessage || "..."}</p>
                                                <p className="text-[10px] text-gray-600 mt-1">Just now • Shirur Express</p>
                                                {broadcastImage && !broadcastLinkPath && (
                                                    <img src={broadcastImage.replace("https://shirur-express.onrender.com", "")} alt="" className="mt-2 w-full max-w-xs rounded-lg" />
                                                )}
                                            </div>
                                        </div>
                                    </div>
                                )}

                                {/* Send Button */}
                                <button
                                    onClick={() => broadcastMutation.mutate({
                                        audience: broadcastAudience,
                                        title: broadcastTitle,
                                        message: broadcastMessage,
                                        navigateTo: broadcastLinkPath || broadcastOpens,
                                        imageUrl: broadcastLinkPath ? undefined : broadcastImage || undefined,
                                    })}
                                    disabled={!broadcastTitle || !broadcastMessage || broadcastMutation.isPending}
                                    className={`w-full py-3.5 rounded-xl text-sm font-semibold flex items-center justify-center gap-2 transition-all ${!broadcastTitle || !broadcastMessage
                                        ? 'bg-gray-800 text-gray-600 cursor-not-allowed'
                                        : 'bg-gradient-to-r from-blue-500 to-purple-600 hover:from-blue-600 hover:to-purple-700 text-white shadow-lg shadow-blue-500/25'
                                        }`}
                                >
                                    {broadcastMutation.isPending ? (
                                        <><Loader2 className="h-4 w-4 animate-spin" /> Sending...</>
                                    ) : (
                                        <><Send className="h-4 w-4" /> Send to {broadcastAudience.replace("_", " ")}</>
                                    )}
                                </button>
                            </div>
                        </div>
                    </div>
                )}

                {/* ═══ FEATURED TAB ═══ */}
                {activeTab === "featured" && (
                    <div className="max-w-4xl mx-auto space-y-6">
                        {/* Type Selection */}
                        <div className="flex gap-2">
                            {(['restaurant', 'cake', 'street_food_vendor'] as const).map(type => (
                                <button
                                    key={type}
                                    onClick={() => { setFeaturedType(type); setFeaturedSearch(""); }}
                                    className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${featuredType === type
                                        ? 'bg-blue-600 text-white'
                                        : 'bg-white/5 text-gray-400 hover:bg-white/10'
                                        }`}
                                >
                                    {type === 'restaurant' ? 'Restaurants' : type === 'cake' ? 'Cakes' : 'Street Food'}
                                </button>
                            ))}
                        </div>

                        {/* Search to filter providers */}
                        <div className="relative mb-6">
                            <Search className="absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-500" />
                            <input
                                placeholder={`Filter ${featuredType.replace("_", " ")} vendors...`}
                                value={featuredSearch}
                                onChange={(e) => setFeaturedSearch(e.target.value)}
                                className="w-full pl-11 pr-4 py-3 rounded-xl bg-[#111827] border border-white/5 text-sm text-white placeholder-gray-600 focus:outline-none focus:border-blue-500/50 transition-colors"
                            />
                        </div>

                        {/* Providers List Accordion */}
                        <div className="space-y-3">
                            {providers?.filter(p => {
                                const catName = p.categoryName?.toLowerCase() || "";
                                // Temporary debug:
                                if (p.businessName?.toLowerCase().includes('abhiruchi')) {
                                    console.log("Found Abhiruchi! Category is:", catName, "ID:", p.id);
                                }

                                // Filter providers based on the selected type
                                if (featuredType === 'restaurant' && !catName.includes('restaurant')) return false;
                                if (featuredType === 'cake' && !catName.includes('cake')) return false;
                                if (featuredType === 'street_food_vendor' && !catName.includes('street')) return false;

                                // Filter by search term
                                if (featuredSearch && !p.businessName?.toLowerCase().includes(featuredSearch.toLowerCase())) return false;

                                return true;
                            }).map(provider => (
                                <ProviderFeaturedAccordion
                                    key={provider.id.toString() + featuredType}
                                    provider={provider}
                                    type={featuredType as "restaurant" | "cake" | "street_food_vendor"}
                                />
                            ))}
                            {providers?.filter(p => {
                                const catName = p.categoryName?.toLowerCase() || "";
                                return (featuredType === 'restaurant' && catName.includes('restaurant')) ||
                                    (featuredType === 'cake' && catName.includes('cake')) ||
                                    (featuredType === 'street_food_vendor' && catName.includes('street'));
                            }).length === 0 && (
                                    <div className="py-12 text-center text-gray-600 bg-[#111827] rounded-xl border border-white/5">
                                        No providers found for this category.
                                    </div>
                                )}
                        </div>
                    </div>
                )}

                {/* ═══ RESTAURANT PRICING TAB ═══ */}
                {activeTab === "restaurant_pricing" && (
                     <AdminRestaurantPricing />
                )}

                {activeTab === "rider_settlements" && <AdminRiderSettlements />}
                {activeTab === "qr_people" && <AdminQrAgents />}
                {activeTab === "technician_forms" && <AdminTechnicianForms />}
                {activeTab === "manager" && <AdminManager />}
                {activeTab === "coupons" && <AdminCoupons />}

                {/* ═══ STREET FOOD TAB ═══ */}
                {activeTab === "street_food" && (
                     <AdminStreetFood />
                )}

                {/* ═══ PROMOTIONS TAB ═══ */}
                {activeTab === "promotions" && (
                     <AdminPromotions />
                )}

                {/* ═══ PROPERTIES TAB ═══ */}
                {activeTab === "properties" && (
                     <AdminProperties />
                )}

                {/* ═══ PHONE LISTINGS TAB ═══ */}
                {activeTab === "phone_listings" && (
                     <AdminPhoneListings />
                )}

                {/* ═══ DISPLAY ORDER TAB ═══ */}
                {activeTab === "display_order" && (
                    <DisplayOrderTab
                        category={displayOrderCategory}
                        setCategory={setDisplayOrderCategory}
                        providers={displayOrderProviders}
                        setProviders={setDisplayOrderProviders}
                        dirty={displayOrderDirty}
                        setDirty={setDisplayOrderDirty}
                    />
                )}

        </AdminShell>
    );
}

// ─── Sub-component for Featured Section Providers ──────────────────
function ProviderFeaturedAccordion({ provider, type }: { provider: Provider, type: "street_food_vendor" | "restaurant" | "cake" }) {
    const { toast } = useToast();
    const [isExpanded, setIsExpanded] = useState(false);

    const { data: menuItems, isLoading } = useQuery({
        queryKey: [`/api/admin/provider-menu/${type}/${provider.id}`],
        queryFn: () => api.get(`/admin/provider-menu/${type === 'street_food_vendor' ? 'street_food' : type}/${provider.id}`).then(r => r.data),
        enabled: isExpanded,
    });

    const togglePopularMutation = useMutation({
        mutationFn: (data: { type: string, id: string, isPopular: boolean, popularOrder?: number }) =>
            api.post("/admin/toggle-popular", data).then(r => r.data),
        onSuccess: (updatedItem) => {
            toast({
                title: "Updated",
                description: `${updatedItem.name || updatedItem.businessName} ${updatedItem.isPopular ? 'added to' : 'removed from'} popular items.`
            });
        },
        onError: (error: any) => {
            toast({ title: "Error", description: error.response?.data?.message || "Failed to update item", variant: "destructive" });
        }
    });

    // We manually update the local cache so the checkbox toggles instantly visually
    const queryClient = useQueryClient();
    
    const handleItemToggle = (item: any) => {
        const newIsPopular = !item.isPopular;

        // Optimistic update
        queryClient.setQueryData(
            [`/api/admin/provider-menu/${type}/${provider.id}`],
            (oldData: any[]) => oldData?.map(i => i.id === item.id ? { ...i, isPopular: newIsPopular } : i)
        );

        togglePopularMutation.mutate({
            type: type === 'street_food_vendor' ? 'street_food' : type,
            id: item.id,
            isPopular: newIsPopular
        });
    };

    const handleItemOrderChange = (item: any, newOrder: number) => {
        // Optimistic update
        queryClient.setQueryData(
            [`/api/admin/provider-menu/${type}/${provider.id}`],
            (oldData: any[]) => oldData?.map(i => i.id === item.id ? { ...i, popularOrder: newOrder } : i)
        );

        togglePopularMutation.mutate({
            type: type === 'street_food_vendor' ? 'street_food' : type,
            id: item.id,
            isPopular: item.isPopular,
            popularOrder: newOrder
        });
    };

    const handleProviderToggle = (e: React.MouseEvent) => {
        e.stopPropagation(); // prevent accordion expansion
        const newIsPopular = !provider.isPopular;
        togglePopularMutation.mutate({
            type: type === 'restaurant' ? 'restaurant' : 'street_food_vendor', // type='cake' doesn't usually toggle the provider but we fallback to it if needed
            id: provider.id,
            isPopular: newIsPopular
        });
        
        // Optimistic update for provider
        queryClient.setQueryData(["/api/admin/service-providers"], (oldData: any[]) => {
            if (!oldData) return oldData;
            return oldData.map(p => p.id === provider.id ? { ...p, isPopular: newIsPopular } : p);
        });
    };

    return (
        <div className="bg-[#111827] border border-white/5 rounded-xl overflow-hidden transition-all">
            {/* Header / Clickable row */}
            <div
                className="flex items-center p-4 cursor-pointer hover:bg-white/[0.02]"
                onClick={() => setIsExpanded(!isExpanded)}
            >
                <div className="flex items-center gap-4 flex-1">
                    <div className="w-10 h-10 rounded-lg bg-gray-800 overflow-hidden shrink-0 flex items-center justify-center border border-white/10">
                        {provider.profileImageUrl ? (
                            <img loading="lazy" decoding="async" src={provider.profileImageUrl} alt="" className="w-full h-full object-cover" />
                        ) : (
                            <Store className="h-5 w-5 text-gray-500" />
                        )}
                    </div>
                    <div>
                        <h4 className="font-semibold text-sm">{provider.businessName}</h4>
                        <p className="text-xs text-gray-400">
                            {type === 'street_food_vendor' && "Street Food Vendor"}
                            {type === 'restaurant' && "Restaurant Provider"}
                            {type === 'cake' && "Cake Baker"}
                        </p>
                    </div>
                </div>
                
                {/* Switch for the Provider itself */}
                {type === 'restaurant' && (
                    <div className="flex items-center gap-3 mr-4" onClick={(e) => e.stopPropagation()}>
                        <span className="text-xs text-gray-400">Popular Vendor</span>
                        <Switch
                            checked={provider.isPopular || false}
                            onCheckedChange={() => handleProviderToggle({ stopPropagation: () => {} } as React.MouseEvent)}
                            disabled={togglePopularMutation.isPending}
                            className={`${provider.isPopular ? 'bg-yellow-500' : 'bg-gray-700'}`}
                        />
                    </div>
                )}

                <div className="flex flex-col items-end">
                    <span className="text-xs text-blue-400 font-medium bg-blue-500/10 px-2 py-1 rounded-md mb-1 border border-blue-500/20">
                        {isExpanded ? "Hide Menu" : "View Menu"}
                    </span>
                    {/* Add a chevron here if wanted in the future */}
                </div>
            </div>

            {/* Expandable Content (Menu Items) */}
            {isExpanded && (
                <div className="border-t border-white/5 bg-black/20 p-4">
                    {isLoading ? (
                        <div className="py-8 flex justify-center"><Loader2 className="h-5 w-5 animate-spin text-blue-500" /></div>
                    ) : !menuItems || !Array.isArray(menuItems) || menuItems.length === 0 ? (
                        <div className="py-6 text-center text-sm text-gray-500">
                            This provider has no items added yet.
                        </div>
                    ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            {menuItems.map((item: any) => (
                                <div key={item.id} className="flex items-center justify-between p-3 rounded-lg bg-white/[0.03] border border-white/5 hover:border-white/10 group">
                                    <div className="flex items-center gap-3 w-full pr-4">
                                        <div className="w-10 h-10 rounded-md bg-gray-800 overflow-hidden shrink-0">
                                            {(item.imageUrl || item.images?.[0]) ? (
                                                <img loading="lazy" decoding="async" src={item.imageUrl || item.images?.[0]} alt="" className="w-full h-full object-cover" />
                                            ) : (
                                                <div className="w-full h-full flex items-center justify-center"><ImageIcon className="h-4 w-4 text-gray-600" /></div>
                                            )}
                                        </div>
                                        <div className="flex-1 truncate">
                                            <h5 className="text-sm font-medium truncate pr-2">{item.name}</h5>
                                            <p className="text-xs text-gray-500">₹{item.price}</p>
                                        </div>
                                    </div>

                                    {/* Toggle Switch */}
                                    <div className="flex items-center justify-end shrink-0 gap-3">
                                        {item.isPopular && (
                                            <div className="flex items-center gap-2">
                                                <span className="text-xs text-gray-400">Order:</span>
                                                <input
                                                    type="number"
                                                    min="0"
                                                    className="w-16 bg-black/50 border border-white/10 rounded-md px-2 py-1 text-sm text-white focus:outline-none focus:border-blue-500"
                                                    defaultValue={item.popularOrder || 0}
                                                    onBlur={(e) => {
                                                        const newVal = parseInt(e.target.value) || 0;
                                                        if (newVal !== item.popularOrder) {
                                                            handleItemOrderChange(item, newVal);
                                                        }
                                                    }}
                                                />
                                            </div>
                                        )}
                                        <Switch
                                            checked={item.isPopular}
                                            onCheckedChange={() => handleItemToggle(item)}
                                            disabled={togglePopularMutation.isPending}
                                            className={`${item.isPopular ? 'bg-yellow-500' : 'bg-gray-700'}`}
                                        />
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}

// ─── Display Order Tab Component ──────────────────────────────────
function DisplayOrderTab({
    category,
    setCategory,
    providers,
    setProviders,
    dirty,
    setDirty,
}: {
    category: string;
    setCategory: (c: string) => void;
    providers: any[];
    setProviders: (p: any[]) => void;
    dirty: boolean;
    setDirty: (d: boolean) => void;
}) {
    const { toast } = useToast();
    const queryClient = useQueryClient();

    const categories = [
        { slug: "restaurants", label: "Restaurants", icon: UtensilsCrossed },
        { slug: "street-food", label: "Street Food", icon: Sandwich },
        { slug: "cake-shop", label: "Cake Shops", icon: Package },
        { slug: "beauty", label: "Beauty Parlors", icon: Scissors },
        { slug: "electrician", label: "Electricians", icon: Zap },
        { slug: "plumber", label: "Plumbers", icon: Wrench },
    ];

    const { data, isLoading, refetch } = useQuery({
        queryKey: ["/api/admin/provider-display-order", category],
        queryFn: () => api.get(`/admin/provider-display-order?category=${category}`).then(r => r.data),
    });

    useEffect(() => {
        if (data && Array.isArray(data)) {
            setProviders(data);
            setDirty(false);
        }
    }, [data, setProviders, setDirty]);

    const saveMutation = useMutation({
        mutationFn: (updates: { id: string; displayOrder: number }[]) =>
            api.put("/admin/provider-display-order", { updates }).then(r => r.data),
        onSuccess: () => {
            toast({ title: "✅ Order Saved!", description: "Display order updated successfully. Changes are live." });
            setDirty(false);
            queryClient.invalidateQueries({ queryKey: ["/api/admin/provider-display-order"] });
        },
        onError: (error: any) => {
            toast({
                title: "Error",
                description: error.response?.data?.message || "Failed to save display order.",
                variant: "destructive",
            });
        },
    });

    const moveItem = (index: number, direction: "up" | "down" | "top" | "bottom") => {
        const newList = [...providers];
        if (direction === "up" && index > 0) {
            [newList[index], newList[index - 1]] = [newList[index - 1], newList[index]];
        } else if (direction === "down" && index < newList.length - 1) {
            [newList[index], newList[index + 1]] = [newList[index + 1], newList[index]];
        } else if (direction === "top" && index > 0) {
            const [item] = newList.splice(index, 1);
            newList.unshift(item);
        } else if (direction === "bottom" && index < newList.length - 1) {
            const [item] = newList.splice(index, 1);
            newList.push(item);
        }
        setProviders(newList);
        setDirty(true);
    };

    const handleSave = () => {
        const updates = providers.map((p, i) => ({
            id: p.id,
            displayOrder: i + 1,
        }));
        saveMutation.mutate(updates);
    };

    const handleReset = () => {
        refetch();
        setDirty(false);
    };

    return (
        <div className="max-w-4xl mx-auto space-y-6">
            {/* Header */}
            <div className="flex items-center justify-between">
                <div>
                    <h2 className="text-xl font-bold flex items-center gap-2">
                        <ArrowUpDown className="h-5 w-5 text-blue-400" />
                        Manage Display Order
                    </h2>
                    <p className="text-sm text-gray-500 mt-1">
                        Control which restaurants and vendors appear first. Drag them up or down to set priority.
                    </p>
                </div>
                <div className="flex items-center gap-3">
                    {dirty && (
                        <button
                            onClick={handleReset}
                            className="px-4 py-2 text-sm rounded-lg bg-white/5 border border-white/10 text-gray-400 hover:text-white hover:bg-white/10 transition-colors"
                        >
                            Reset
                        </button>
                    )}
                    <button
                        onClick={handleSave}
                        disabled={!dirty || saveMutation.isPending}
                        className={`px-5 py-2.5 text-sm rounded-xl font-semibold flex items-center gap-2 transition-all ${
                            dirty
                                ? 'bg-gradient-to-r from-blue-600 to-purple-600 text-white shadow-lg shadow-blue-500/25 hover:shadow-blue-500/40'
                                : 'bg-white/5 text-gray-600 cursor-not-allowed'
                        }`}
                    >
                        {saveMutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
                        Save Order
                    </button>
                </div>
            </div>

            {/* Category Selector */}
            <div className="flex gap-2 overflow-x-auto pb-2 scrollbar-hide">
                {categories.map((cat) => (
                    <button
                        key={cat.slug}
                        onClick={() => { setCategory(cat.slug); setDirty(false); }}
                        className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium whitespace-nowrap transition-all ${
                            category === cat.slug
                                ? 'bg-blue-500/20 text-blue-400 border border-blue-500/30'
                                : 'bg-white/5 text-gray-400 border border-white/5 hover:bg-white/10 hover:text-gray-300'
                        }`}
                    >
                        <cat.icon className="h-4 w-4" />
                        {cat.label}
                    </button>
                ))}
            </div>

            {/* Dirty indicator */}
            {dirty && (
                <div className="flex items-center gap-2 px-4 py-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-400 text-sm">
                    <AlertCircle className="h-4 w-4 shrink-0" />
                    <span>You have unsaved changes. Click <strong>"Save Order"</strong> to apply.</span>
                </div>
            )}

            {/* Provider List */}
            <div className="rounded-2xl bg-[#111827] border border-white/5 overflow-hidden">
                <div className="px-6 py-4 border-b border-white/5 flex items-center justify-between">
                    <h3 className="font-semibold flex items-center gap-2">
                        <GripVertical className="h-4 w-4 text-gray-500" />
                        {categories.find(c => c.slug === category)?.label || "Providers"}
                        <span className="text-sm text-gray-500 font-normal ml-2">({providers.length} total)</span>
                    </h3>
                    <span className="text-xs text-gray-500 bg-white/5 px-3 py-1 rounded-full">
                        Position #1 = Top
                    </span>
                </div>

                {isLoading ? (
                    <div className="flex items-center justify-center py-16">
                        <Loader2 className="h-8 w-8 animate-spin text-blue-400" />
                    </div>
                ) : providers.length === 0 ? (
                    <div className="text-center py-16 text-gray-600">
                        <Store className="h-10 w-10 mx-auto mb-3 opacity-50" />
                        <p>No providers found for this category.</p>
                    </div>
                ) : (
                    <div className="divide-y divide-white/5">
                        {providers.map((provider, index) => (
                            <div
                                key={provider.id}
                                className={`flex items-center gap-4 px-6 py-4 transition-all hover:bg-white/[0.02] ${
                                    index === 0 ? 'bg-blue-500/[0.03]' : ''
                                }`}
                            >
                                {/* Position Number */}
                                <div className={`w-9 h-9 rounded-xl flex items-center justify-center text-sm font-bold shrink-0 ${
                                    index === 0
                                        ? 'bg-gradient-to-br from-yellow-500/20 to-amber-500/20 text-yellow-400 border border-yellow-500/30'
                                        : index === 1
                                            ? 'bg-gray-500/15 text-gray-300 border border-gray-500/20'
                                            : index === 2
                                                ? 'bg-orange-500/15 text-orange-400 border border-orange-500/20'
                                                : 'bg-white/5 text-gray-500 border border-white/5'
                                }`}>
                                    {index + 1}
                                </div>

                                {/* Provider Image */}
                                <div className="w-10 h-10 rounded-lg overflow-hidden bg-white/5 shrink-0">
                                    {provider.profileImageUrl ? (
                                        <img loading="lazy" decoding="async"
                                            src={provider.profileImageUrl}
                                            alt={provider.businessName}
                                            className="w-full h-full object-cover"
                                        />
                                    ) : (
                                        <div className="w-full h-full flex items-center justify-center">
                                            <Store className="h-5 w-5 text-gray-600" />
                                        </div>
                                    )}
                                </div>

                                {/* Provider Info */}
                                <div className="flex-1 min-w-0">
                                    <h4 className="font-medium text-sm truncate">{provider.businessName}</h4>
                                    <div className="flex items-center gap-2 mt-0.5">
                                        <span className="text-xs text-gray-500 truncate">{provider.address}</span>
                                        {provider.isAvailable === false && (
                                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-red-500/20 text-red-400 border border-red-500/30 font-medium">
                                                Closed
                                            </span>
                                        )}
                                        {provider.isPopular && (
                                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-yellow-500/20 text-yellow-400 border border-yellow-500/30 font-medium">
                                                Popular
                                            </span>
                                        )}
                                    </div>
                                </div>

                                {/* Rating Input */}
                                <div className="hidden sm:flex items-center gap-1.5 shrink-0 bg-white/5 px-2 py-1.5 rounded-lg border border-white/10 hover:border-white/20 transition-colors focus-within:border-blue-500/50">
                                    <Star className="h-3.5 w-3.5 text-yellow-500 fill-yellow-500/20" />
                                    <input
                                        type="number"
                                        min="0"
                                        max="5"
                                        step="0.1"
                                        value={provider.rating || '4.50'}
                                        onChange={(e) => {
                                            const newList = [...providers];
                                            newList[index] = { ...newList[index], rating: e.target.value };
                                            setProviders(newList);
                                            setDirty(true);
                                        }}
                                        className="w-12 bg-transparent text-xs text-white outline-none font-medium tabular-nums"
                                    />
                                </div>

                                {/* Action Buttons */}
                                <div className="flex items-center gap-1 shrink-0">
                                    <button
                                        onClick={() => moveItem(index, "top")}
                                        disabled={index === 0}
                                        title="Move to Top"
                                        className="p-1.5 rounded-lg hover:bg-white/10 text-gray-500 hover:text-white disabled:opacity-20 disabled:cursor-not-allowed transition-colors"
                                    >
                                        <ChevronUp className="h-4 w-4" />
                                        <ChevronUp className="h-4 w-4 -mt-3" />
                                    </button>
                                    <button
                                        onClick={() => moveItem(index, "up")}
                                        disabled={index === 0}
                                        title="Move Up"
                                        className="p-2 rounded-lg hover:bg-white/10 text-gray-500 hover:text-white disabled:opacity-20 disabled:cursor-not-allowed transition-colors"
                                    >
                                        <ChevronUp className="h-4 w-4" />
                                    </button>
                                    <button
                                        onClick={() => moveItem(index, "down")}
                                        disabled={index === providers.length - 1}
                                        title="Move Down"
                                        className="p-2 rounded-lg hover:bg-white/10 text-gray-500 hover:text-white disabled:opacity-20 disabled:cursor-not-allowed transition-colors"
                                    >
                                        <ChevronDown className="h-4 w-4" />
                                    </button>
                                    <button
                                        onClick={() => moveItem(index, "bottom")}
                                        disabled={index === providers.length - 1}
                                        title="Move to Bottom"
                                        className="p-1.5 rounded-lg hover:bg-white/10 text-gray-500 hover:text-white disabled:opacity-20 disabled:cursor-not-allowed transition-colors"
                                    >
                                        <ChevronDown className="h-4 w-4" />
                                        <ChevronDown className="h-4 w-4 -mt-3" />
                                    </button>
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </div>

            {/* Sticky Save Bar (when dirty) */}
            {dirty && (
                <div className="sticky bottom-4 z-50 flex justify-center animate-in slide-in-from-bottom-2">
                    <button
                        onClick={handleSave}
                        disabled={saveMutation.isPending}
                        className="px-8 py-3.5 rounded-2xl bg-gradient-to-r from-blue-600 to-purple-600 text-white font-bold shadow-2xl shadow-blue-500/30 hover:shadow-blue-500/50 flex items-center gap-3 transition-all hover:scale-[1.02]"
                    >
                        {saveMutation.isPending ? (
                            <Loader2 className="h-5 w-5 animate-spin" />
                        ) : (
                            <ArrowUpDown className="h-5 w-5" />
                        )}
                        Save Display Order ({providers.length} providers)
                    </button>
                </div>
            )}
        </div>
    );
}
