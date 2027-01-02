// The bill form for a service booking, used by the admin and the manager.
// They can fill it in before the work starts and change it until it is paid.
import { useState } from "react";
import { MessageCircle, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import api from "@/lib/api";

export type BookingBill = {
  id: string; total: string; paymentStatus: string | null; serviceCharge: string; spareParts: { part: string; cost: number }[];
};

const FIELD = "bg-white/[0.04] border-white/10 text-white placeholder:text-gray-500";
const rs = (v: unknown) => `₹${(Number(v) || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
export const isBillPaid = (bill: { paymentStatus: string | null } | null | undefined) => ["completed", "paid"].includes(bill?.paymentStatus || "");

export function BookingBillDialog({ title, subtitle, note, bill, estimatedCost, saveTo, onSaved, onClose }: {
  title: string; subtitle: string; note?: string;
  bill: BookingBill | null; estimatedCost?: string | null;
  /** API path the form is sent to. */
  saveTo: string;
  onSaved: () => void; onClose: () => void;
}) {
  const { toast } = useToast();
  const [charge, setCharge] = useState(String(Number(bill?.serviceCharge ?? estimatedCost) || ""));
  const [parts, setParts] = useState<{ part: string; cost: string }[]>((bill?.spareParts || []).map((p) => ({ part: p.part, cost: String(p.cost) })));
  const [payment, setPayment] = useState<"cash" | "online" | "later" | null>(null);
  const [saving, setSaving] = useState(false);
  const total = (Number(charge) || 0) + parts.reduce((s, p) => s + (Number(p.cost) || 0), 0);
  const ready = total > 0 && !!payment && parts.every((p) => p.part.trim() && p.cost !== "");
  const editPart = (n: number, change: Partial<{ part: string; cost: string }>) => setParts(parts.map((p, i) => (i === n ? { ...p, ...change } : p)));

  const save = async () => {
    setSaving(true);
    try {
      const { data } = await api.post(saveTo, {
        serviceCharge: Number(charge) || 0, spareParts: parts.map((p) => ({ part: p.part, cost: Number(p.cost) })), payment,
      });
      toast({ title: data?.message || "Bill saved" });
      onClose();
    } catch (e: any) {
      toast({ title: "Bill not saved", description: e?.response?.data?.message || "Please try again.", variant: "destructive" });
    } finally {
      setSaving(false);
      onSaved();
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-md overflow-y-auto border-white/10 bg-[#111827] text-white" data-testid="booking-bill-dialog">
        <DialogHeader><DialogTitle>{title}</DialogTitle><DialogDescription className="text-gray-400">{subtitle}</DialogDescription></DialogHeader>
        {note && <p className="rounded-lg bg-blue-500/10 p-2.5 text-xs text-blue-200">{note}</p>}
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
          <button onClick={() => setParts([...parts, { part: "", cost: "" }])} className="flex min-h-[40px] items-center gap-1 text-sm font-semibold text-blue-400"><Plus className="h-4 w-4" /> Add spare part</button>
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
        <Button className="min-h-[48px] bg-emerald-600 text-white hover:bg-emerald-700" disabled={!ready || saving} onClick={save}>{saving ? "Saving..." : "Save bill"}</Button>
      </DialogContent>
    </Dialog>
  );
}

/** Opens WhatsApp with the bill written out, for customers who have notifications off. */
export function SendBillOnWhatsApp({ bill, phone, service, className = "" }: { bill: BookingBill; phone: string | null | undefined; service: string; className?: string }) {
  const digits = (phone || "").replace(/\D/g, "").slice(-10);
  const text = [
    `🧾 *Shirur Express बिल*`, service, "",
    `Service charge: ${rs(bill.serviceCharge)}`,
    ...bill.spareParts.map((p) => `${p.part}: ${rs(p.cost)}`),
    `*एकूण: ${rs(bill.total)}*`, "",
    isBillPaid(bill) ? "✅ पैसे मिळाले. धन्यवाद!" : `बिल पाहण्यासाठी आणि पैसे भरण्यासाठी:\nhttps://shirur-express.onrender.com/pay/invoice/${bill.id}`,
  ].join("\n");
  return (
    <a href={`https://wa.me/${digits.length === 10 ? `91${digits}` : ""}?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer"
      className={`inline-flex items-center justify-center gap-1.5 rounded-lg border border-green-500/30 bg-green-500/15 font-semibold text-green-300 hover:bg-green-500/25 ${className}`}>
      <MessageCircle className="h-4 w-4" /> Send on WhatsApp
    </a>
  );
}
