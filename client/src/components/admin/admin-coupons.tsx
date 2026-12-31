import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import api from "@/lib/api";
import { useToast } from "@/hooks/use-toast";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  Copy, Download, Loader2, Pencil, Plus, Search, Shuffle, TicketPercent, Trash2, Truck, Users, Percent, IndianRupee,
} from "lucide-react";
import FreeDeliveryCode from "@/components/admin/free-delivery-code";
import { describeCoupon, scopeLabel, type CouponDiscountType, type CouponScope } from "@shared/coupons";

interface AdminCoupon {
  id: string;
  code: string;
  description: string | null;
  discountType: CouponDiscountType;
  discountValue: string;
  maxDiscount: string | null;
  minOrderAmount: string;
  appliesTo: CouponScope;
  startsAt: string | null;
  endsAt: string | null;
  maxTotalUses: number | null;
  maxUsesPerUser: number | null;
  firstOrderOnly: boolean;
  isPublic: boolean;
  isActive: boolean;
  batchId: string | null;
  createdAt: string | null;
  summary: string;
  uses: number;
  totalDiscount: number;
}

interface Redemption {
  id: string;
  order_type: string;
  order_id: string;
  discount_amount: number;
  created_at: string;
  username: string | null;
  phone: string | null;
  order_status: string | null;
  order_total: number | null;
  counts: boolean;
}

interface FormState {
  mode: "single" | "bulk";
  code: string;
  count: string;
  prefix: string;
  description: string;
  discountType: CouponDiscountType;
  discountValue: string;
  maxDiscount: string;
  minOrderAmount: string;
  appliesTo: CouponScope;
  startsAt: string; // datetime-local
  endsAt: string;
  maxTotalUses: string;
  maxUsesPerUser: string;
  firstOrderOnly: boolean;
  isPublic: boolean;
  isActive: boolean;
}

const EMPTY_FORM: FormState = {
  mode: "single", code: "", count: "10", prefix: "", description: "",
  discountType: "percent", discountValue: "10", maxDiscount: "", minOrderAmount: "",
  appliesTo: "all", startsAt: "", endsAt: "", maxTotalUses: "", maxUsesPerUser: "1",
  firstOrderOnly: false, isPublic: false, isActive: true,
};

const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const randomCode = (n = 8) => Array.from({ length: n }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join("");

/** Date → value for <input type="datetime-local"> in this device's time zone. */
function toLocalInput(d: Date | string | null): string {
  if (!d) return "";
  const date = new Date(d);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
const endOfToday = () => { const d = new Date(); d.setHours(23, 59, 0, 0); return d; };
const daysFromNow = (days: number) => { const d = endOfToday(); d.setDate(d.getDate() + days); return d; };

const fmtDate = (d: string | null) =>
  d ? new Date(d).toLocaleString("en-IN", { day: "numeric", month: "short", year: "2-digit", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" }) : "";

function couponStatus(c: AdminCoupon): { label: string; className: string } {
  const now = Date.now();
  if (!c.isActive) return { label: "Off", className: "bg-gray-500/20 text-gray-300 border-gray-500/30" };
  if (c.endsAt && new Date(c.endsAt).getTime() <= now) return { label: "Expired", className: "bg-red-500/15 text-red-300 border-red-500/30" };
  if (c.maxTotalUses != null && c.uses >= c.maxTotalUses) return { label: "Used up", className: "bg-orange-500/15 text-orange-300 border-orange-500/30" };
  if (c.startsAt && new Date(c.startsAt).getTime() > now) return { label: "Scheduled", className: "bg-sky-500/15 text-sky-300 border-sky-500/30" };
  return { label: "Live", className: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30" };
}

function formFromCoupon(c: AdminCoupon): FormState {
  return {
    mode: "single", code: c.code, count: "1", prefix: "", description: c.description || "",
    discountType: c.discountType,
    discountValue: c.discountType === "free_delivery" ? "" : String(parseFloat(c.discountValue)),
    maxDiscount: c.maxDiscount ? String(parseFloat(c.maxDiscount)) : "",
    minOrderAmount: parseFloat(c.minOrderAmount) > 0 ? String(parseFloat(c.minOrderAmount)) : "",
    appliesTo: c.appliesTo, startsAt: toLocalInput(c.startsAt), endsAt: toLocalInput(c.endsAt),
    maxTotalUses: c.maxTotalUses != null ? String(c.maxTotalUses) : "",
    maxUsesPerUser: c.maxUsesPerUser != null ? String(c.maxUsesPerUser) : "",
    firstOrderOnly: c.firstOrderOnly, isPublic: c.isPublic, isActive: c.isActive,
  };
}

function payloadFromForm(f: FormState) {
  return {
    code: f.mode === "single" ? f.code : undefined,
    count: f.mode === "bulk" ? Number(f.count) || 1 : 1,
    prefix: f.mode === "bulk" ? f.prefix : undefined,
    description: f.description,
    discountType: f.discountType,
    discountValue: f.discountType === "free_delivery" ? 0 : f.discountValue,
    maxDiscount: f.discountType === "percent" ? f.maxDiscount : null,
    minOrderAmount: f.minOrderAmount,
    appliesTo: f.appliesTo,
    startsAt: f.startsAt ? new Date(f.startsAt).toISOString() : null,
    endsAt: f.endsAt ? new Date(f.endsAt).toISOString() : null,
    maxTotalUses: f.maxTotalUses,
    maxUsesPerUser: f.maxUsesPerUser,
    firstOrderOnly: f.firstOrderOnly,
    isPublic: f.isPublic,
    isActive: f.isActive,
  };
}

function downloadCsv(list: AdminCoupon[], name: string) {
  const rows = [["Code", "Offer", "Valid until"], ...list.map((c) => [c.code, c.summary, c.endsAt ? fmtDate(c.endsAt) : "No expiry"])];
  const csv = rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

const darkInput = "bg-white/5 border-white/10 text-white placeholder:text-gray-500 [color-scheme:dark]";
const selectClass = "w-full h-10 rounded-md px-3 text-sm bg-[#1a2234] border border-white/10 text-white";

export default function AdminCoupons() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "Live" | "Scheduled" | "Expired" | "Used up" | "Off">("all");
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<AdminCoupon | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [createdBatch, setCreatedBatch] = useState<AdminCoupon[] | null>(null);
  const [usesFor, setUsesFor] = useState<AdminCoupon | null>(null);

  const { data: coupons = [], isLoading, isError } = useQuery<AdminCoupon[]>({
    queryKey: ["/api/admin/coupons"],
    queryFn: () => api.get("/admin/coupons").then((r) => (Array.isArray(r.data) ? r.data : [])),
    refetchInterval: 60000,
  });

  const { data: redemptions, isLoading: usesLoading } = useQuery<Redemption[]>({
    queryKey: ["/api/admin/coupons", usesFor?.id, "redemptions"],
    queryFn: () => api.get(`/admin/coupons/${usesFor!.id}/redemptions`).then((r) => r.data),
    enabled: !!usesFor,
  });

  const refresh = () => queryClient.invalidateQueries({ queryKey: ["/api/admin/coupons"] });
  const errorToast = (title: string) => (err: any) =>
    toast({ title, description: err.response?.data?.message || err.message, variant: "destructive" });

  const saveMutation = useMutation({
    mutationFn: async () => {
      const body = payloadFromForm(form);
      if (editing) return (await api.patch(`/admin/coupons/${editing.id}`, body)).data;
      return (await api.post("/admin/coupons", body)).data;
    },
    onSuccess: (data) => {
      refresh();
      setFormOpen(false);
      if (editing) {
        toast({ title: "Coupon updated" });
      } else if (data.coupons?.length > 1) {
        setCreatedBatch(data.coupons.map((c: any) => ({ ...c, summary: describeCoupon({ ...c, discountValue: parseFloat(c.discountValue), maxDiscount: c.maxDiscount ? parseFloat(c.maxDiscount) : null, minOrderAmount: parseFloat(c.minOrderAmount) }), uses: 0, totalDiscount: 0 })));
      } else if (data.coupons?.[0]) {
        const code = data.coupons[0].code;
        navigator.clipboard?.writeText(code).catch(() => {});
        toast({ title: `Coupon ${code} created`, description: "Code copied to clipboard." });
      }
    },
    onError: errorToast("Could not save coupon"),
  });

  const toggleMutation = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) => api.patch(`/admin/coupons/${id}`, { isActive }),
    onSuccess: refresh,
    onError: errorToast("Could not update coupon"),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.delete(`/admin/coupons/${id}`),
    onSuccess: () => { refresh(); toast({ title: "Coupon deleted" }); },
    onError: errorToast("Could not delete coupon"),
  });

  const openCreate = (preset?: Partial<FormState>) => {
    setEditing(null);
    setForm({ ...EMPTY_FORM, code: preset?.mode === "bulk" ? "" : randomCode(), ...preset });
    setFormOpen(true);
  };
  const openEdit = (c: AdminCoupon) => {
    setEditing(c);
    setForm(formFromCoupon(c));
    setFormOpen(true);
  };
  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => setForm((f) => ({ ...f, [key]: value }));

  const filtered = useMemo(() => {
    const q = search.trim().toUpperCase();
    return coupons.filter((c) =>
      (!q || c.code.includes(q) || (c.description || "").toUpperCase().includes(q)) &&
      (statusFilter === "all" || couponStatus(c).label === statusFilter));
  }, [coupons, search, statusFilter]);

  const liveCount = coupons.filter((c) => couponStatus(c).label === "Live").length;
  const totalUses = coupons.reduce((s, c) => s + c.uses, 0);
  const totalDiscount = coupons.reduce((s, c) => s + c.totalDiscount, 0);

  const copy = (text: string, what = "Code") => {
    navigator.clipboard?.writeText(text).then(() => toast({ title: `${what} copied` })).catch(() => {});
  };

  return (
    <div className="space-y-4">
      <Card className="bg-[#111827] border-white/10 text-white">
        <CardContent className="p-4 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
            <div>
              <h2 className="text-xl font-bold flex items-center gap-2"><TicketPercent className="h-5 w-5 text-pink-400" /> Coupons</h2>
              <p className="text-sm text-gray-400">
                Discount codes customers enter at checkout. The discount comes out of Shirur Express's share; restaurants are paid as usual.
              </p>
            </div>
            <Button className="bg-pink-600 hover:bg-pink-700 shrink-0" onClick={() => openCreate()}>
              <Plus className="h-4 w-4 mr-1" /> New coupon
            </Button>
          </div>

          <FreeDeliveryCode />

          {/* Quick start for the common kinds */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
            <QuickStart icon={Users} title="One-time code" hint="Works for a single order, then stops"
              onClick={() => openCreate({ discountType: "flat", discountValue: "50", maxTotalUses: "1", maxUsesPerUser: "1" })} />
            <QuickStart icon={Percent} title="% off for a period" hint="Everyone, between two dates"
              onClick={() => openCreate({ discountType: "percent", discountValue: "20", maxDiscount: "100", startsAt: toLocalInput(new Date()), endsAt: toLocalInput(daysFromNow(7)), isPublic: true })} />
            <QuickStart icon={Truck} title="Free delivery for everyone" hint="All customers see it at checkout"
              onClick={() => openCreate({ discountType: "free_delivery", discountValue: "", isPublic: true })} />
            <QuickStart icon={Shuffle} title="Bulk one-time codes" hint="Many unique codes to hand out"
              onClick={() => openCreate({ mode: "bulk", discountType: "flat", discountValue: "50", maxTotalUses: "1", maxUsesPerUser: "1", count: "20" })} />
          </div>

          <div className="grid grid-cols-3 gap-2">
            <Stat label="Live coupons" value={String(liveCount)} />
            <Stat label="Times used" value={String(totalUses)} />
            <Stat label="Discount given" value={`₹${totalDiscount.toFixed(0)}`} />
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-500" />
              <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search codes…" className={`pl-9 ${darkInput}`} />
            </div>
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as any)} className={`${selectClass} sm:w-44`}>
              <option value="all">All statuses</option>
              <option value="Live">Live</option>
              <option value="Scheduled">Scheduled</option>
              <option value="Used up">Used up</option>
              <option value="Expired">Expired</option>
              <option value="Off">Turned off</option>
            </select>
          </div>
        </CardContent>
      </Card>

      {isLoading ? (
        <div className="py-16 flex justify-center text-gray-400"><Loader2 className="h-7 w-7 animate-spin" /></div>
      ) : isError ? (
        <p className="text-center text-red-400 py-10">Could not load coupons. Please try again.</p>
      ) : filtered.length === 0 ? (
        <p className="text-center text-gray-500 py-12">{coupons.length === 0 ? "No coupons yet. Create your first one above." : "No coupons match."}</p>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {filtered.map((c) => {
            const status = couponStatus(c);
            return (
              <Card key={c.id} className="bg-[#111827] border-white/10 text-white">
                <CardContent className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <button onClick={() => copy(c.code)} className="font-mono text-lg font-bold tracking-wide hover:text-pink-300 flex items-center gap-1.5" title="Copy code">
                        {c.code} <Copy className="h-3.5 w-3.5 text-gray-500" />
                      </button>
                      <p className="text-sm text-gray-300">{c.summary}</p>
                      {c.description && <p className="text-xs text-gray-500 mt-0.5">{c.description}</p>}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className={`text-[11px] px-2 py-0.5 rounded-full border ${status.className}`}>{status.label}</span>
                      <Switch checked={c.isActive} onCheckedChange={(isActive) => toggleMutation.mutate({ id: c.id, isActive })} aria-label="Coupon on or off" />
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-1.5 text-[11px]">
                    <Chip>{scopeLabel(c.appliesTo)}</Chip>
                    <Chip>{c.maxTotalUses === 1 ? "One-time code" : c.maxTotalUses ? `${c.maxTotalUses} uses total` : "Unlimited uses"}</Chip>
                    {c.maxUsesPerUser != null && c.maxTotalUses !== 1 && <Chip>{c.maxUsesPerUser}× per customer</Chip>}
                    {c.firstOrderOnly && <Chip>First order only</Chip>}
                    {c.isPublic && <Chip>Shown at checkout</Chip>}
                    {c.batchId && <Chip>Bulk batch</Chip>}
                  </div>

                  <div className="text-xs text-gray-400">
                    {c.startsAt || c.endsAt ? (
                      <>Valid {c.startsAt ? `from ${fmtDate(c.startsAt)} ` : ""}{c.endsAt ? `until ${fmtDate(c.endsAt)}` : "with no end date"}</>
                    ) : "Valid any time, no end date"}
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/5">
                    <button className="text-sm text-gray-300 hover:text-white" onClick={() => setUsesFor(c)}>
                      Used <b>{c.uses}</b>{c.maxTotalUses ? ` / ${c.maxTotalUses}` : ""} · ₹{c.totalDiscount.toFixed(0)} off
                    </button>
                    <div className="flex gap-1">
                      <Button size="sm" variant="ghost" className="h-8 text-gray-300 hover:text-white hover:bg-white/10" onClick={() => openEdit(c)}>
                        <Pencil className="h-4 w-4" />
                      </Button>
                      <Button size="sm" variant="ghost" className="h-8 text-red-400 hover:text-red-300 hover:bg-red-500/10"
                        onClick={() => { if (confirm(`Delete coupon ${c.code}? Orders that already used it keep their discount.`)) deleteMutation.mutate(c.id); }}>
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* ─── Create / edit ─── */}
      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent className="bg-[#111827] border-white/10 text-white max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editing ? `Edit ${editing.code}` : "New coupon"}</DialogTitle>
            <DialogDescription className="text-gray-400">
              {editing ? "Changes apply to orders placed from now on." : "Set what it gives, who can use it and for how long."}
            </DialogDescription>
          </DialogHeader>

          <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); saveMutation.mutate(); }}>
            {!editing && (
              <Segmented
                value={form.mode}
                onChange={(v) => setForm((f) => ({ ...f, mode: v, ...(v === "bulk" ? { maxTotalUses: "1", maxUsesPerUser: "1" } : { code: f.code || randomCode() }) }))}
                options={[{ value: "single", label: "One code" }, { value: "bulk", label: "Generate many codes" }]}
              />
            )}

            {form.mode === "single" ? (
              <Field label="Code" hint="Customers type this at checkout. Letters, numbers, - and _.">
                <div className="flex gap-2">
                  <Input value={form.code} onChange={(e) => set("code", e.target.value.toUpperCase().replace(/\s+/g, ""))}
                    className={`font-mono uppercase ${darkInput}`} maxLength={30} required placeholder="e.g. WELCOME50" />
                  <Button type="button" variant="outline" className="bg-white/5 border-white/10 text-white shrink-0" onClick={() => set("code", randomCode())} title="Random code">
                    <Shuffle className="h-4 w-4" />
                  </Button>
                </div>
              </Field>
            ) : (
              <div className="grid grid-cols-2 gap-3">
                <Field label="How many codes">
                  <Input type="number" min={2} max={500} value={form.count} onChange={(e) => set("count", e.target.value)} className={darkInput} required />
                </Field>
                <Field label="Prefix (optional)" hint="e.g. DIWALI → DIWALI-7KQ3MX">
                  <Input value={form.prefix} onChange={(e) => set("prefix", e.target.value.toUpperCase().replace(/\s+/g, ""))} className={`font-mono uppercase ${darkInput}`} maxLength={19} />
                </Field>
              </div>
            )}

            <Field label="Discount">
              <Segmented
                value={form.discountType}
                onChange={(v) => set("discountType", v)}
                options={[{ value: "percent", label: "% off" }, { value: "flat", label: "₹ off" }, { value: "free_delivery", label: "Free delivery" }, { value: "flat_free_delivery", label: "₹ off + free delivery" }]}
              />
            </Field>

            {form.discountType !== "free_delivery" && (
              <div className="grid grid-cols-2 gap-3">
                <Field label={form.discountType === "percent" ? "Percent off" : "Amount off (₹)"}>
                  <div className="relative">
                    <Input type="number" min={1} max={form.discountType === "percent" ? 100 : undefined} step="any" value={form.discountValue}
                      onChange={(e) => set("discountValue", e.target.value)} className={`pr-8 ${darkInput}`} required />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-500 text-sm">
                      {form.discountType === "percent" ? <Percent className="h-3.5 w-3.5" /> : <IndianRupee className="h-3.5 w-3.5" />}
                    </span>
                  </div>
                </Field>
                {form.discountType === "percent" && (
                  <Field label="Max discount (₹)" hint="Empty = no cap">
                    <Input type="number" min={1} step="any" value={form.maxDiscount} onChange={(e) => set("maxDiscount", e.target.value)} className={darkInput} />
                  </Field>
                )}
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <Field label="Minimum order (₹)" hint="Item total before fees">
                <Input type="number" min={0} step="any" value={form.minOrderAmount} onChange={(e) => set("minOrderAmount", e.target.value)} className={darkInput} placeholder="0" />
              </Field>
              <Field label="Works on">
                <select value={form.appliesTo} onChange={(e) => set("appliesTo", e.target.value as CouponScope)} className={selectClass}>
                  <option value="all">All orders</option>
                  <option value="food">Food (restaurants, street food)</option>
                  <option value="grocery">Grocery & cakes</option>
                </select>
              </Field>
            </div>

            <div className="space-y-2">
              <div className="grid grid-cols-2 gap-3">
                <Field label="Starts" hint="Empty = right away">
                  <Input type="datetime-local" value={form.startsAt} onChange={(e) => set("startsAt", e.target.value)} className={darkInput} />
                </Field>
                <Field label="Ends" hint="Empty = never expires">
                  <Input type="datetime-local" value={form.endsAt} onChange={(e) => set("endsAt", e.target.value)} className={darkInput} />
                </Field>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {[
                  { label: "Today only", end: endOfToday() },
                  { label: "3 days", end: daysFromNow(3) },
                  { label: "7 days", end: daysFromNow(7) },
                  { label: "30 days", end: daysFromNow(30) },
                ].map((p) => (
                  <button key={p.label} type="button" className="text-xs px-2.5 py-1 rounded-full bg-white/5 border border-white/10 hover:bg-white/10"
                    onClick={() => setForm((f) => ({ ...f, startsAt: toLocalInput(new Date()), endsAt: toLocalInput(p.end) }))}>
                    {p.label}
                  </button>
                ))}
                <button type="button" className="text-xs px-2.5 py-1 rounded-full bg-white/5 border border-white/10 hover:bg-white/10"
                  onClick={() => setForm((f) => ({ ...f, startsAt: "", endsAt: "" }))}>
                  No limit
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Field label={form.mode === "bulk" ? "Uses per code" : "Total uses"} hint="1 = one-time code · empty = unlimited">
                <Input type="number" min={1} value={form.maxTotalUses} onChange={(e) => set("maxTotalUses", e.target.value)} className={darkInput} placeholder="Unlimited" />
              </Field>
              <Field label="Uses per customer" hint="Empty = unlimited">
                <Input type="number" min={1} value={form.maxUsesPerUser} onChange={(e) => set("maxUsesPerUser", e.target.value)} className={darkInput} placeholder="Unlimited" />
              </Field>
            </div>

            <Field label="Note for customers (optional)" hint={`Shown at checkout. Default: "${describeCoupon({ code: "", discountType: form.discountType, discountValue: Number(form.discountValue) || 0, maxDiscount: Number(form.maxDiscount) || null, minOrderAmount: Number(form.minOrderAmount) || 0 })}"`}>
              <Input value={form.description} onChange={(e) => set("description", e.target.value)} className={darkInput} maxLength={200} placeholder="e.g. Diwali special 🎆" />
            </Field>

            <div className="space-y-2 rounded-lg bg-white/5 border border-white/10 p-3">
              <Toggle label="First order only" hint="Only customers who have never ordered" checked={form.firstOrderOnly} onChange={(v) => set("firstOrderOnly", v)} />
              <Toggle label="Show in checkout offers" hint="Customers see it and tap Apply. Off = secret code you share yourself." checked={form.isPublic} onChange={(v) => set("isPublic", v)} />
              <Toggle label="Active" hint="Turn off to pause the coupon" checked={form.isActive} onChange={(v) => set("isActive", v)} />
            </div>

            <Button type="submit" className="w-full bg-pink-600 hover:bg-pink-700" disabled={saveMutation.isPending}>
              {saveMutation.isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              {editing ? "Save changes" : form.mode === "bulk" ? `Generate ${Number(form.count) || 0} codes` : "Create coupon"}
            </Button>
          </form>
        </DialogContent>
      </Dialog>

      {/* ─── Codes just generated in bulk ─── */}
      <Dialog open={!!createdBatch} onOpenChange={(open) => !open && setCreatedBatch(null)}>
        <DialogContent className="bg-[#111827] border-white/10 text-white max-w-md">
          <DialogHeader>
            <DialogTitle>{createdBatch?.length} codes created</DialogTitle>
            <DialogDescription className="text-gray-400">{createdBatch?.[0]?.summary}. Copy them or download a CSV to share.</DialogDescription>
          </DialogHeader>
          <div className="max-h-64 overflow-y-auto rounded-lg bg-black/30 p-3 font-mono text-sm grid grid-cols-2 gap-1">
            {createdBatch?.map((c) => <span key={c.id}>{c.code}</span>)}
          </div>
          <div className="flex gap-2">
            <Button className="flex-1" variant="secondary" onClick={() => copy(createdBatch!.map((c) => c.code).join("\n"), "Codes")}>
              <Copy className="h-4 w-4 mr-1" /> Copy all
            </Button>
            <Button className="flex-1 bg-pink-600 hover:bg-pink-700" onClick={() => downloadCsv(createdBatch!, `coupons-${new Date().toISOString().slice(0, 10)}.csv`)}>
              <Download className="h-4 w-4 mr-1" /> Download CSV
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* ─── Who used a coupon ─── */}
      <Dialog open={!!usesFor} onOpenChange={(open) => !open && setUsesFor(null)}>
        <DialogContent className="bg-[#111827] border-white/10 text-white max-w-lg max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="font-mono">{usesFor?.code}</DialogTitle>
            <DialogDescription className="text-gray-400">Orders placed with this coupon. Cancelled orders don't count as a use.</DialogDescription>
          </DialogHeader>
          {usesLoading ? (
            <div className="py-8 flex justify-center"><Loader2 className="h-6 w-6 animate-spin text-gray-400" /></div>
          ) : !redemptions || redemptions.length === 0 ? (
            <p className="text-center text-gray-500 py-8">Nobody has used this coupon yet.</p>
          ) : (
            <div className="space-y-2">
              {redemptions.map((r) => (
                <div key={r.id} className={`rounded-lg border p-3 text-sm ${r.counts ? "bg-white/5 border-white/10" : "bg-white/[0.02] border-white/5 opacity-60"}`}>
                  <div className="flex justify-between gap-2">
                    <span className="font-semibold">{r.username || "Customer"}{r.phone ? <a href={`tel:${r.phone}`} className="text-blue-400 font-normal"> · {r.phone}</a> : null}</span>
                    <span className="text-green-400 font-semibold">−₹{Number(r.discount_amount).toFixed(0)}</span>
                  </div>
                  <div className="text-xs text-gray-400 mt-0.5">
                    {fmtDate(r.created_at)} · {r.order_type.replace("_", " ")} #{r.order_id.slice(0, 8)}
                    {r.order_total != null && ` · paid ₹${Number(r.order_total).toFixed(0)}`}
                    {r.order_status && ` · ${r.order_status.replace(/_/g, " ")}`}
                  </div>
                </div>
              ))}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function QuickStart({ icon: Icon, title, hint, onClick }: { icon: any; title: string; hint: string; onClick: () => void }) {
  return (
    <button onClick={onClick} className="text-left rounded-lg bg-white/5 border border-white/10 hover:border-pink-500/50 hover:bg-pink-500/5 p-3 transition-colors">
      <Icon className="h-4 w-4 text-pink-400 mb-1" />
      <p className="text-sm font-semibold">{title}</p>
      <p className="text-[11px] text-gray-500">{hint}</p>
    </button>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-white/5 border border-white/10 p-3">
      <p className="text-[11px] uppercase tracking-wide text-gray-400">{label}</p>
      <p className="text-lg font-bold">{value}</p>
    </div>
  );
}

function Chip({ children }: { children: React.ReactNode }) {
  return <span className="px-2 py-0.5 rounded-full bg-white/5 border border-white/10 text-gray-300">{children}</span>;
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1">
      <Label className="text-gray-300 text-xs">{label}</Label>
      {children}
      {hint && <p className="text-[11px] text-gray-500">{hint}</p>}
    </div>
  );
}

function Toggle({ label, hint, checked, onChange }: { label: string; hint: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex items-center justify-between gap-3 cursor-pointer">
      <span>
        <span className="text-sm font-medium block">{label}</span>
        <span className="text-[11px] text-gray-500">{hint}</span>
      </span>
      <Switch checked={checked} onCheckedChange={onChange} />
    </label>
  );
}

function Segmented<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: { value: T; label: string }[] }) {
  return (
    <div className={`${options.length > 3 ? "grid grid-cols-2" : "flex"} gap-1 p-1 rounded-lg bg-white/5 border border-white/10`}>
      {options.map((o) => (
        <button key={o.value} type="button" onClick={() => onChange(o.value)}
          className={`flex-1 rounded-md px-2 py-1.5 text-sm font-medium transition-colors ${value === o.value ? "bg-pink-600 text-white" : "text-gray-400 hover:text-white"}`}>
          {o.label}
        </button>
      ))}
    </div>
  );
}
