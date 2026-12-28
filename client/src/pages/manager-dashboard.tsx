// The manager's panel: deliveries, technician bookings (step by step to the printed
// bill), vendors and history. No user list, no analytics, no earnings.
import { useEffect, useState } from "react";
import { useLocation } from "wouter";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarCheck, Check, History, Loader2, MapPin, Navigation, Phone, Plus, Store, Trash2, Truck, Wrench } from "lucide-react";
import api from "@/lib/api";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import { AdminShell, type AdminNavGroup } from "@/components/admin/admin-shell";
import { ProviderLocationDialog } from "@/components/admin/ProviderLocationDialog";
import { ProviderPhoneDialog } from "@/components/admin/ProviderPhoneDialog";
import { PrintOrderBillButton } from "@/components/print-order-bill-button";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { deliveryDirectionsUrl, displayDeliveryAddress } from "@shared/delivery-address";
import { isCallRequest } from "@shared/call-request";
import { GROCERY_ACTION_LABEL, groceryStaffLabel } from "@shared/grocery-status";
import { KITCHEN_STEPS, TAKEABLE_ORDER_STATUSES, type BookingStep, type BookingVisit } from "@shared/manager";

type Person = { name: string; phone: string | null; email?: string | null };
type Order = {
  id: string; orderType: "grocery" | "restaurant" | "street_food"; status: string; createdAt: string; amount: string; isCod: boolean;
  deliveryMode: string | null; scheduledDeliveryTime: string | null; deliveryAddress: string;
  items: { name: string; quantity: number; price: number }[];
  customer: Person; shop: Person & { address: string | null };
  rider: { name: string; phone: string | null; isMe: boolean; accepted: boolean } | null;
  payShop: { amount: number; missingPrices: number } | null;
};
type Booking = {
  id: string; serviceType: string; status: string; createdAt: string; scheduledAt: string | null; preferredTimeSlots: string[] | null; isUrgent: boolean;
  problem: string | null; notes: string | null; address: string; estimatedCost: string | null; customer: Person;
  technician: (Person & { id: string }) | null; invoice: { id: string; total: string; paymentStatus: string } | null;
  visit: BookingVisit | null; next: "assign" | BookingStep | "finish" | "collect_payment" | "done";
};
type Vendor = {
  id: string; businessName: string; categoryName: string; address: string; phone: string | null;
  latitude: string | null; longitude: string | null; isAvailable: boolean | null;
};
type Tab = "deliveries" | "bookings" | "vendors" | "history";

const CARD = "rounded-2xl border border-white/10 bg-[#111827] p-4";
const FIELD = "bg-white/[0.04] border-white/10 text-white placeholder:text-gray-500";
const TYPE_LABEL = { grocery: "🛒 Grocery", restaurant: "🍽️ Restaurant", street_food: "🌮 Street food" };
const pretty = (s: string) => s.replace(/[_-]/g, " ").replace(/^\w/, (c) => c.toUpperCase());
const when = (d: string | null) => (d ? new Date(d).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" }) : "");
const rs = (v: unknown) => `₹${(Number(v) || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
const errorText = (e: any) => e?.response?.data?.message || e?.message || "Please try again.";

function useAction() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (run: () => Promise<any>) => (await run()).data,
    onSuccess: (data: any) => toast({ title: data?.message || "Saved" }),
    onError: (e) => toast({ title: "Not done", description: errorText(e), variant: "destructive" }),
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/manager"] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/providers"] });
    },
  });
}

function CallButton({ phone, label }: { phone: string | null | undefined; label: string }) {
  if (!phone) return null;
  return (
    <a href={`tel:${phone}`} className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/15 px-3 text-sm font-semibold text-emerald-300">
      <Phone className="h-4 w-4" /> {label}
    </a>
  );
}

function CustomerBox({ person, address, link }: { person: Person; address: string; link: string | null }) {
  return (
    <div className="mt-3 rounded-xl bg-white/[0.04] p-3 text-sm">
      <p className="text-xs text-gray-400">Customer</p>
      <p className="font-semibold text-gray-100">{person.name}</p>
      {person.phone && <p className="text-gray-300">{person.phone}</p>}
      {person.email && <p className="break-all text-gray-400">{person.email}</p>}
      <p className="mt-1 flex gap-1.5 text-gray-300"><MapPin className="mt-0.5 h-4 w-4 shrink-0 text-gray-500" /><span className="min-w-0 break-words">{address || "No address given. Call the customer."}</span></p>
      <div className="mt-2 flex flex-wrap gap-2">
        <CallButton phone={person.phone} label="Call customer" />
        {link && (
          <a href={link} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-blue-500/30 bg-blue-500/15 px-3 text-sm font-semibold text-blue-300">
            <Navigation className="h-4 w-4" /> Open map
          </a>
        )}
      </div>
    </div>
  );
}

const Empty = ({ children }: { children: string }) => <p className="py-12 text-center text-sm text-gray-500">{children}</p>;
const Loading = () => <Loader2 className="mx-auto my-12 h-7 w-7 animate-spin text-gray-500" />;
const LoadError = ({ onRetry }: { onRetry: () => void }) => (
  <div className="py-12 text-center text-sm text-gray-400">Could not load. <button onClick={onRetry} className="font-semibold text-blue-400 underline">Try again</button></div>
);

// ---------- deliveries ----------

function OrderCard({ order, history }: { order: Order; history?: boolean }) {
  const action = useAction();
  const mine = !!order.rider?.isMe;
  const waitingAtShop = [...TAKEABLE_ORDER_STATUSES, "assigned"].includes(order.status);
  const beforePickup = waitingAtShop || order.status === "arrived_at_pickup";
  const kitchen = KITCHEN_STEPS.filter((s) => (s.after as readonly string[]).includes(order.status));
  const rider = (path: string) => action.mutate(() => api.post(`/rider/orders/${order.id}/${path}`, { orderType: order.orderType }));
  const manager = (path: string) => action.mutate(() => api.post(`/manager/orders/${order.orderType}/${order.id}/${path}`));

  return (
    <div className={`${CARD} ${mine && !history ? "border-blue-500/40" : ""}`} data-testid={`order-${order.id}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-bold text-gray-100">{order.shop.name}</p>
          <p className="text-xs text-gray-400">{TYPE_LABEL[order.orderType]} · #{order.id.slice(0, 8)} · {when(order.createdAt)}</p>
        </div>
        <span className="shrink-0 rounded-full bg-white/10 px-2.5 py-1 text-xs font-semibold text-gray-200">{order.orderType === "grocery" ? groceryStaffLabel(order.status) : pretty(order.status)}</span>
      </div>
      {order.deliveryMode === "scheduled" && order.scheduledDeliveryTime && (
        <p className="mt-2 text-sm font-semibold text-amber-300">Deliver at {order.scheduledDeliveryTime}</p>
      )}
      <ul className="mt-3 space-y-0.5 text-sm text-gray-300">
        {order.items.map((i, n) => <li key={n} className="flex justify-between gap-3"><span className="min-w-0">{i.quantity} × {i.name}</span><span className="shrink-0">{rs(i.price * i.quantity)}</span></li>)}
      </ul>
      <div className="mt-3 flex justify-between gap-3 border-t border-white/10 pt-2 text-sm font-bold">
        <span className={order.isCod ? "text-amber-300" : "text-emerald-300"}>{order.isCod ? "Collect cash" : "Paid online"}</span><span>{rs(order.amount)}</span>
      </div>
      {mine && order.payShop && !history && (
        <div className="mt-1 flex justify-between gap-3 text-sm text-gray-300">
          <span>Pay at the shop</span>
          <span className="font-semibold">{order.payShop.missingPrices ? "Ask the shop" : rs(order.payShop.amount)}</span>
        </div>
      )}
      <CustomerBox person={order.customer} address={displayDeliveryAddress(order.deliveryAddress)} link={deliveryDirectionsUrl(order.deliveryAddress)} />
      {order.rider && !mine && <p className="mt-3 text-sm text-gray-300">Delivery partner: <b>{order.rider.name}</b></p>}

      {!history && kitchen.length > 0 && (
        <div className="mt-3">
          <p className="mb-1.5 text-xs text-gray-400">Order status</p>
          <div className="flex flex-wrap gap-2">
            {kitchen.map((s) => (
              <Button key={s.status} variant="outline" className="min-h-[40px] border-violet-500/40 bg-violet-500/15 px-3 text-sm text-violet-200 hover:bg-violet-500/25 hover:text-white" disabled={action.isPending}
                onClick={() => action.mutate(() => api.post(`/manager/orders/${order.orderType}/${order.id}/status`, { status: s.status }))}>{order.orderType === "grocery" ? GROCERY_ACTION_LABEL[s.status] : s.label}</Button>
            ))}
          </div>
        </div>
      )}
      {!history && (
        <div className="mt-3 flex flex-wrap gap-2">
          <CallButton phone={order.shop.phone} label="Call shop" />
          {!order.rider && TAKEABLE_ORDER_STATUSES.includes(order.status) && (
            <Button className="min-h-[44px] flex-1 bg-blue-600 text-white hover:bg-blue-700" disabled={action.isPending} onClick={() => manager("take")}><Truck className="mr-2 h-4 w-4" /> I will deliver</Button>
          )}
          {mine && !order.rider!.accepted && beforePickup && (
            <Button className="min-h-[44px] flex-1 bg-blue-600 text-white hover:bg-blue-700" disabled={action.isPending} onClick={() => rider("confirm")}>Accept order</Button>
          )}
          {mine && order.rider!.accepted && beforePickup && (
            <Button className="min-h-[44px] flex-1 bg-blue-600 text-white hover:bg-blue-700" disabled={action.isPending} onClick={() => rider("picked-up")}>Picked up</Button>
          )}
          {mine && beforePickup && (
            <Button variant="outline" className="min-h-[44px] border-white/20 bg-transparent text-gray-300" disabled={action.isPending}
              onClick={() => { if (window.confirm("Hand this order back? The admin will give it to another partner.")) manager("release"); }}>Hand back</Button>
          )}
          {mine && ["out_for_delivery", "picked_up"].includes(order.status) && (
            <Button className="min-h-[44px] flex-1 bg-emerald-600 text-white hover:bg-emerald-700" disabled={action.isPending} onClick={() => rider("verify-delivery")}><Check className="mr-2 h-4 w-4" /> Delivered</Button>
          )}
        </div>
      )}
      {history && mine && order.status === "delivered" && <PrintOrderBillButton orderType={order.orderType} orderId={order.id} className="mt-3 min-h-[44px] w-full bg-blue-600 text-white hover:bg-blue-700" />}
    </div>
  );
}

function Deliveries({ orders }: { orders: Order[] }) {
  const mine = orders.filter((o) => o.rider?.isMe);
  const waiting = orders.filter((o) => !o.rider);
  const others = orders.filter((o) => o.rider && !o.rider.isMe);
  if (orders.length === 0) return <Empty>No deliveries right now. New orders ring here.</Empty>;
  return (
    <div className="space-y-6">
      {([["My deliveries", mine], ["New orders", waiting], ["With other partners", others]] as const).map(([title, list]) => list.length > 0 && (
        <section key={title}>
          <h2 className="mb-2 text-sm font-bold text-gray-300">{title} ({list.length})</h2>
          <div className="grid gap-3 md:grid-cols-2">{list.map((o) => <OrderCard key={o.id} order={o} />)}</div>
        </section>
      ))}
    </div>
  );
}

// ---------- bookings ----------

const STEPS: { id: Booking["next"]; label: string }[] = [
  { id: "assign", label: "Assign technician" },
  { id: "called", label: "Call customer" },
  { id: "visited", label: "Reach the site with the technician" },
  { id: "task_shown", label: "Show the technician the work" },
  { id: "finish", label: "Work done, make bill" },
];
const STEP_DONE_LABEL: Partial<Record<Booking["next"], string>> = {
  called: "Called, booking confirmed", visited: "We reached the site", task_shown: "Work shown to technician", finish: "Work done: make bill",
};

function BookingCard({ booking, onAssign, onBill, history }: { booking: Booking; onAssign?: () => void; onBill?: () => void; history?: boolean }) {
  const action = useAction();
  const post = (path: string, body?: object) => action.mutate(() => api.post(`/manager/bookings/${booking.id}/${path}`, body));
  const at = STEPS.findIndex((s) => s.id === booking.next);
  const done = at === -1 ? STEPS.length : at;
  const billed = ["collect_payment", "done"].includes(booking.next) && !!booking.invoice;

  return (
    <div className={CARD} data-testid={`booking-${booking.id}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-bold text-gray-100">{booking.problem || `${pretty(booking.serviceType)} work`}</p>
          <p className="text-xs text-gray-400">{pretty(booking.serviceType)} · #{booking.id.slice(0, 8)} · {when(booking.createdAt)}</p>
        </div>
        <span className="shrink-0 rounded-full bg-white/10 px-2.5 py-1 text-xs font-semibold text-gray-200">{pretty(booking.status)}</span>
      </div>
      {booking.isUrgent && <p className="mt-2 text-sm font-bold text-red-400">Urgent</p>}
      {isCallRequest(booking.preferredTimeSlots)
        ? <p className="mt-2 text-sm font-semibold text-sky-300">Customer asked for a call first</p>
        : booking.scheduledAt && <p className="mt-2 text-sm text-gray-300">Visit time: <b>{when(booking.scheduledAt)}</b></p>}
      {booking.notes && <p className="mt-1 break-words text-sm text-gray-400">Note: {booking.notes}</p>}
      <CustomerBox person={booking.customer} address={displayDeliveryAddress(booking.address)} link={deliveryDirectionsUrl(booking.address) || (booking.address ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(booking.address)}` : null)} />
      {booking.technician && (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white/[0.04] p-3 text-sm">
          <div className="min-w-0"><p className="text-xs text-gray-400">Technician</p><p className="font-semibold text-gray-100">{booking.technician.name}</p></div>
          {!history && <CallButton phone={booking.technician.phone} label="Call technician" />}
        </div>
      )}
      {booking.invoice && <p className="mt-3 flex justify-between border-t border-white/10 pt-2 text-sm font-bold"><span>Bill</span><span>{rs(booking.invoice.total)} · {["completed", "paid"].includes(booking.invoice.paymentStatus) ? "Paid" : "Not paid"}</span></p>}

      {!history && (
        <>
          <ol className="mt-4 space-y-2">
            {STEPS.map((s, n) => (
              <li key={s.id} className={`flex items-center gap-2.5 text-sm ${n < done ? "text-emerald-300" : n === done ? "font-semibold text-white" : "text-gray-500"}`}>
                <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${n < done ? "bg-emerald-500/20" : n === done ? "bg-blue-600" : "bg-white/5"}`}>{n < done ? <Check className="h-3.5 w-3.5" /> : n + 1}</span>
                {s.label}
              </li>
            ))}
          </ol>
          <div className="mt-4 flex flex-wrap gap-2">
            {booking.next === "assign" && <Button className="min-h-[44px] flex-1 bg-blue-600 text-white hover:bg-blue-700" onClick={onAssign}><Wrench className="mr-2 h-4 w-4" /> Assign technician</Button>}
            {["called", "visited", "task_shown"].includes(booking.next) && (
              <Button className="min-h-[44px] flex-1 bg-blue-600 text-white hover:bg-blue-700" disabled={action.isPending} onClick={() => post("step", { step: booking.next })}>{STEP_DONE_LABEL[booking.next]}</Button>
            )}
            {booking.next === "finish" && <Button className="min-h-[44px] flex-1 bg-emerald-600 text-white hover:bg-emerald-700" onClick={onBill}>{STEP_DONE_LABEL.finish}</Button>}
            {booking.next === "collect_payment" && (
              <>
                <Button className="min-h-[44px] flex-1 bg-emerald-600 text-white hover:bg-emerald-700" disabled={action.isPending} onClick={() => post("payment", { payment: "cash" })}>Cash received</Button>
                <Button className="min-h-[44px] flex-1 bg-emerald-600 text-white hover:bg-emerald-700" disabled={action.isPending} onClick={() => post("payment", { payment: "online" })}>UPI received</Button>
              </>
            )}
            {["called", "visited", "task_shown"].includes(booking.next) && <Button variant="outline" className="min-h-[44px] border-white/20 bg-transparent text-gray-300" onClick={onAssign}>Change technician</Button>}
            {booking.next !== "collect_payment" && (
              <Button variant="ghost" className="min-h-[44px] text-red-400 hover:bg-red-500/10 hover:text-red-300" disabled={action.isPending}
                onClick={() => { if (window.confirm("Cancel this booking? The customer will be told.")) post("cancel"); }}>Cancel booking</Button>
            )}
          </div>
        </>
      )}
      {billed && <PrintOrderBillButton orderType="booking" orderId={booking.id} className="mt-3 min-h-[44px] w-full bg-blue-600 text-white hover:bg-blue-700" />}
    </div>
  );
}

function AssignDialog({ booking, onClose }: { booking: Booking; onClose: () => void }) {
  const action = useAction();
  const { data, isError, refetch } = useQuery<(Person & { id: string; category: string; address: string; isAvailable: boolean })[]>({
    queryKey: ["/api/manager", "technicians"], queryFn: () => api.get("/manager/technicians").then((r) => r.data),
  });
  // Matching trade first.
  const list = data?.slice().sort((a, b) => Number(b.category.toLowerCase().includes(booking.serviceType)) - Number(a.category.toLowerCase().includes(booking.serviceType)));
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[85vh] max-w-md overflow-y-auto border-white/10 bg-[#111827] text-white">
        <DialogHeader><DialogTitle>Choose a technician</DialogTitle><DialogDescription className="text-gray-400">They get your number, not the customer's.</DialogDescription></DialogHeader>
        {isError ? <LoadError onRetry={refetch} /> : !list ? <Loading /> : list.length === 0 ? <Empty>No technicians yet. Add one in Vendors.</Empty> : list.map((t) => (
          <button key={t.id} disabled={action.isPending || t.id === booking.technician?.id}
            onClick={() => action.mutate(() => api.post(`/manager/bookings/${booking.id}/assign`, { providerId: t.id }), { onSuccess: onClose })}
            className="w-full rounded-xl border border-white/10 bg-white/[0.04] p-3 text-left hover:border-blue-500/50 disabled:opacity-50">
            <p className="font-semibold">{t.name}{t.id === booking.technician?.id ? " (now)" : ""}</p>
            <p className="text-xs text-gray-400">{t.category} · {t.phone || "No phone"}{t.isAvailable ? "" : " · Not available"}</p>
          </button>
        ))}
      </DialogContent>
    </Dialog>
  );
}

function BillDialog({ booking, onClose }: { booking: Booking; onClose: () => void }) {
  const action = useAction();
  const [charge, setCharge] = useState(booking.estimatedCost ? String(Number(booking.estimatedCost)) : "");
  const [parts, setParts] = useState<{ part: string; cost: string }[]>([]);
  const [payment, setPayment] = useState<"cash" | "online" | "later" | null>(null);
  const total = (Number(charge) || 0) + parts.reduce((s, p) => s + (Number(p.cost) || 0), 0);
  const ready = total > 0 && !!payment && parts.every((p) => p.part.trim() && p.cost !== "");
  const editPart = (n: number, change: Partial<{ part: string; cost: string }>) => setParts(parts.map((p, i) => (i === n ? { ...p, ...change } : p)));
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-md overflow-y-auto border-white/10 bg-[#111827] text-white">
        <DialogHeader><DialogTitle>Final bill</DialogTitle><DialogDescription className="text-gray-400">{booking.problem || pretty(booking.serviceType)} · {booking.customer.name}</DialogDescription></DialogHeader>
        <label className="text-sm">Service charge (₹)
          <Input type="number" inputMode="decimal" min={0} value={charge} onChange={(e) => setCharge(e.target.value)} className={`${FIELD} mt-1`} />
        </label>
        <div className="space-y-2">
          <p className="text-sm">Spare parts</p>
          {parts.map((p, n) => (
            <div key={n} className="flex gap-2">
              <Input aria-label="Part name" placeholder="Part name" value={p.part} onChange={(e) => editPart(n, { part: e.target.value })} className={FIELD} />
              <Input aria-label="Part price" type="number" inputMode="decimal" min={0} placeholder="₹" value={p.cost} onChange={(e) => editPart(n, { cost: e.target.value })} className={`${FIELD} w-24`} />
              <button aria-label="Remove part" onClick={() => setParts(parts.filter((_, i) => i !== n))} className="p-2 text-gray-400 hover:text-red-400"><Trash2 className="h-4 w-4" /></button>
            </div>
          ))}
          <button onClick={() => setParts([...parts, { part: "", cost: "" }])} className="flex items-center gap-1 text-sm font-semibold text-blue-400"><Plus className="h-4 w-4" /> Add part</button>
        </div>
        <div>
          <p className="mb-2 text-sm">Payment</p>
          <div className="grid grid-cols-3 gap-2">
            {([["cash", "Cash taken"], ["online", "UPI taken"], ["later", "Not paid"]] as const).map(([id, label]) => (
              <button key={id} aria-pressed={payment === id} onClick={() => setPayment(id)} className={`min-h-[44px] rounded-lg border text-sm font-semibold ${payment === id ? "border-blue-500 bg-blue-600 text-white" : "border-white/15 text-gray-300"}`}>{label}</button>
            ))}
          </div>
        </div>
        <p className="flex justify-between border-t border-white/10 pt-3 text-lg font-bold"><span>Total</span><span>{rs(total)}</span></p>
        <Button className="min-h-[48px] bg-emerald-600 text-white hover:bg-emerald-700" disabled={!ready || action.isPending}
          onClick={() => action.mutate(() => api.post(`/manager/bookings/${booking.id}/finish`, {
            serviceCharge: Number(charge) || 0, spareParts: parts.map((p) => ({ part: p.part, cost: Number(p.cost) })), payment,
          }), { onSuccess: onClose })}>Save bill</Button>
      </DialogContent>
    </Dialog>
  );
}

// ---------- vendors ----------

function Vendors() {
  const action = useAction();
  const [search, setSearch] = useState("");
  const [adding, setAdding] = useState(false);
  const empty = { businessName: "", categoryId: "", phone: "", email: "", password: "", address: "" };
  const [form, setForm] = useState(empty);
  const { data: vendors, isError, refetch } = useQuery<Vendor[]>({ queryKey: ["/api/admin/providers"], queryFn: () => api.get("/admin/providers").then((r) => r.data) });
  const { data: categories } = useQuery<{ id: string; name: string; slug: string }[]>({ queryKey: ["/api/service-categories"], queryFn: () => api.get("/service-categories").then((r) => r.data) });
  const q = search.trim().toLowerCase();
  const shown = vendors?.filter((v) => !q || `${v.businessName} ${v.categoryName}`.toLowerCase().includes(q));
  const ready = Object.values(form).every((v) => v.trim()) && /^[6-9]\d{9}$/.test(form.phone);

  const remove = (v: Vendor) => {
    const typed = window.prompt(`Remove ${v.businessName} and its menu from the app?\nType REMOVE to confirm.`);
    if (typed?.trim().toUpperCase() === "REMOVE") action.mutate(() => api.delete(`/manager/vendors/${v.id}`));
  };

  return (
    <div className="space-y-4">
      <div className="flex gap-2">
        <Input placeholder="Search vendors" value={search} onChange={(e) => setSearch(e.target.value)} className={FIELD} />
        <Button className="shrink-0 bg-blue-600 text-white hover:bg-blue-700" onClick={() => setAdding(!adding)}><Plus className="mr-1 h-4 w-4" /> Add vendor</Button>
      </div>
      {adding && (
        <form className={`${CARD} grid gap-3 sm:grid-cols-2`} onSubmit={(e) => {
          e.preventDefault();
          action.mutate(() => api.post("/admin/create-provider", form), { onSuccess: () => { setForm(empty); setAdding(false); } });
        }}>
          <label className="text-sm">Shop or technician name<Input value={form.businessName} onChange={(e) => setForm({ ...form, businessName: e.target.value })} className={`${FIELD} mt-1`} /></label>
          <label className="text-sm">Type
            <select value={form.categoryId} onChange={(e) => setForm({ ...form, categoryId: e.target.value })} className="mt-1 h-10 w-full rounded-md border border-white/10 bg-[#1a2035] px-3 text-sm text-white">
              <option value="">Choose</option>{categories?.filter((c) => !["grocery", "delivery-partner"].includes(c.slug)).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
          <label className="text-sm">Mobile number<Input inputMode="numeric" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value.replace(/\D/g, "").slice(0, 10) })} className={`${FIELD} mt-1`} /></label>
          <label className="text-sm">Email<Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className={`${FIELD} mt-1`} /></label>
          <label className="text-sm">Password for their login<Input type="password" autoComplete="new-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} className={`${FIELD} mt-1`} /></label>
          <label className="text-sm">Address<Input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} className={`${FIELD} mt-1`} /></label>
          <Button type="submit" disabled={!ready || action.isPending} className="min-h-[44px] bg-emerald-600 text-white hover:bg-emerald-700 sm:col-span-2">Add vendor</Button>
        </form>
      )}
      {isError ? <LoadError onRetry={refetch} /> : !shown ? <Loading /> : shown.length === 0 ? <Empty>No vendors found.</Empty> : (
        <div className="grid gap-3 md:grid-cols-2">
          {shown.map((v) => (
            <div key={v.id} className={CARD} data-testid={`vendor-${v.id}`}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0"><p className="font-bold text-gray-100">{v.businessName}</p><p className="text-xs text-gray-400">{v.categoryName} · {v.isAvailable ? "Open" : "Closed"}</p></div>
                <button onClick={() => remove(v)} disabled={action.isPending} aria-label={`Remove ${v.businessName}`} className="rounded-lg p-2 text-red-400 hover:bg-red-500/10"><Trash2 className="h-4 w-4" /></button>
              </div>
              <p className="mt-2 break-words text-sm text-gray-400">{v.address}</p>
              <div className="mt-2 flex flex-wrap gap-2"><ProviderLocationDialog provider={v} /><ProviderPhoneDialog provider={v} /></div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ---------- history ----------

function HistoryTab() {
  const [kind, setKind] = useState<"orders" | "bookings">("orders");
  const orders = useQuery<Order[]>({ queryKey: ["/api/manager", "orders", "history"], queryFn: () => api.get("/manager/orders?history=1").then((r) => r.data), enabled: kind === "orders" });
  const bookings = useQuery<Booking[]>({ queryKey: ["/api/manager", "bookings", "history"], queryFn: () => api.get("/manager/bookings?history=1").then((r) => r.data), enabled: kind === "bookings" });
  const active = kind === "orders" ? orders : bookings;
  return (
    <div className="space-y-4">
      <div className="grid max-w-sm grid-cols-2 gap-1 rounded-xl bg-white/5 p-1">
        {(["orders", "bookings"] as const).map((k) => <button key={k} aria-pressed={kind === k} onClick={() => setKind(k)} className={`min-h-[40px] rounded-lg text-sm font-semibold ${kind === k ? "bg-blue-600 text-white" : "text-gray-400"}`}>{pretty(k)}</button>)}
      </div>
      {active.isError ? <LoadError onRetry={active.refetch} /> : !active.data ? <Loading /> : active.data.length === 0 ? <Empty>Nothing here yet.</Empty> : (
        <div className="grid gap-3 md:grid-cols-2">
          {kind === "orders" ? orders.data!.map((o) => <OrderCard key={o.id} order={o} history />) : bookings.data!.map((b) => <BookingCard key={b.id} booking={b} history />)}
        </div>
      )}
    </div>
  );
}

// ---------- page ----------

const META: Record<Tab, { title: string; description: string }> = {
  deliveries: { title: "Deliveries", description: "Food and grocery orders" },
  bookings: { title: "Bookings", description: "Electrician, plumber and repair visits" },
  vendors: { title: "Vendors", description: "Add or remove restaurants, shops and technicians" },
  history: { title: "History", description: "Finished orders and bookings" },
};
const isTab = (v: string): v is Tab => v in META;

export default function ManagerDashboard() {
  const { user, isLoading, logout } = useAuth();
  const [, setLocation] = useLocation();
  const [tab, setTab] = useState<Tab>(() => { const h = window.location.hash.slice(1); return isTab(h) ? h : "deliveries"; });
  const [assignId, setAssignId] = useState<string | null>(null);
  const [billId, setBillId] = useState<string | null>(null);
  const isManager = user?.role === "manager";

  useEffect(() => {
    if (user && !isManager) setLocation("/");
    else if (!user && !isLoading) setLocation("/login?mode=login");
  }, [user, isManager, isLoading, setLocation]);

  useEffect(() => {
    document.documentElement.classList.add("dark");
    return () => document.documentElement.classList.remove("dark");
  }, []);

  // The Android app's notification token, so new orders ring on this phone.
  useEffect(() => {
    if (!isManager) return;
    try {
      const token = (window as any).AndroidApp?.getFcmToken?.();
      if (token) void api.post("/users/fcm-token", { token }).catch(() => {});
    } catch { /* not in the app */ }
  }, [isManager]);

  const live = { enabled: isManager, refetchInterval: 20000, refetchOnWindowFocus: true };
  const orders = useQuery<Order[]>({ queryKey: ["/api/manager", "orders"], queryFn: () => api.get("/manager/orders").then((r) => r.data), ...live });
  const bookings = useQuery<Booking[]>({ queryKey: ["/api/manager", "bookings"], queryFn: () => api.get("/manager/bookings").then((r) => r.data), ...live });

  // While he carries an order, customers see where he is (same as every delivery partner).
  const delivering = !!orders.data?.some((o) => o.rider?.isMe);
  useEffect(() => {
    if (!delivering || !navigator.geolocation) return;
    const send = () => navigator.geolocation.getCurrentPosition(
      (p) => void api.patch("/delivery-partner/location", { latitude: p.coords.latitude, longitude: p.coords.longitude }).catch(() => {}), () => {});
    send();
    const timer = setInterval(send, 30000);
    return () => clearInterval(timer);
  }, [delivering]);

  if (!isManager) return <div className="min-h-screen bg-[#0a0e1a] pt-24"><Loading /></div>;

  const groups: AdminNavGroup[] = [{ label: "Manager", items: [
    { id: "deliveries", label: "Deliveries", icon: Truck, badge: orders.data?.filter((o) => !o.rider || o.rider.isMe).length },
    { id: "bookings", label: "Bookings", icon: CalendarCheck, badge: bookings.data?.length },
    { id: "vendors", label: "Vendors", icon: Store },
    { id: "history", label: "History", icon: History },
  ] }];
  const assignBooking = bookings.data?.find((b) => b.id === assignId);
  const billBooking = bookings.data?.find((b) => b.id === billId && b.next === "finish");

  return (
    <AdminShell
      groups={groups} activeId={tab} title={META[tab].title} description={META[tab].description} roleLabel="Manager"
      bottomNavIds={["deliveries", "bookings", "vendors", "history"]}
      onSelect={(id) => { if (!isTab(id)) return; setTab(id); window.history.replaceState(null, "", `#${id}`); window.scrollTo({ top: 0 }); }}
      onPrintBill={() => setLocation("/billing")}
      onLogout={async () => { await logout().catch(() => {}); setLocation("/login?mode=login"); }}
    >
      {tab === "deliveries" && (orders.isError && !orders.data ? <LoadError onRetry={orders.refetch} /> : !orders.data ? <Loading /> : <Deliveries orders={orders.data} />)}
      {tab === "bookings" && (bookings.isError && !bookings.data ? <LoadError onRetry={bookings.refetch} /> : !bookings.data ? <Loading /> : bookings.data.length === 0 ? <Empty>No bookings right now. New bookings ring here.</Empty> : (
        <div className="grid items-start gap-3 md:grid-cols-2">
          {bookings.data.map((b) => <BookingCard key={b.id} booking={b} onAssign={() => setAssignId(b.id)} onBill={() => setBillId(b.id)} />)}
        </div>
      ))}
      {tab === "vendors" && <Vendors />}
      {tab === "history" && <HistoryTab />}
      {assignBooking && <AssignDialog booking={assignBooking} onClose={() => setAssignId(null)} />}
      {billBooking && <BillDialog booking={billBooking} onClose={() => setBillId(null)} />}
    </AdminShell>
  );
}
