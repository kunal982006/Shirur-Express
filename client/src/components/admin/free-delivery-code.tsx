import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Copy, Loader2, MessageCircle, Truck } from "lucide-react";
import api from "@/lib/api";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { COUPON_CODE_PATTERN, normalizeCouponCode, type CouponScope } from "@shared/coupons";

const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const randomFreeCode = () => "FREE" + Array.from({ length: 5 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join("");

const inputClass = "bg-white/5 border-white/10 text-white placeholder:text-gray-500";
const VALID_DAYS = [3, 7, 15, 30];

/** Last minute of the day, `days` days from now. */
function endAfter(days: number) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  d.setHours(23, 59, 0, 0);
  return d;
}

export function freeDeliveryMessage(o: { name: string; code: string; endsAt: Date; appliesTo: CouponScope; sorry: boolean }) {
  const until = o.endsAt.toLocaleDateString("en-IN", { day: "numeric", month: "long" });
  const on = o.appliesTo === "food" ? "next food order" : o.appliesTo === "grocery" ? "next grocery order" : "next order";
  return [
    `Hi${o.name.trim() ? ` ${o.name.trim()}` : ""}! 😊`,
    "",
    o.sorry
      ? "We're really sorry about your last Shirur Express order. You deserved better service."
      : "Thank you for ordering with Shirur Express!",
    "",
    `Here is FREE DELIVERY on your ${on}. Enter this code at checkout:`,
    `*${o.code}*`,
    "",
    `Valid for one order, till ${until}.`,
  ].join("\n");
}

/** One short form for a private, one-time free delivery code, with a message ready to send. */
export default function FreeDeliveryCode() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [days, setDays] = useState(7);
  const [appliesTo, setAppliesTo] = useState<CouponScope>("all");
  const [sorry, setSorry] = useState(true);
  const [message, setMessage] = useState<{ code: string; text: string } | null>(null);

  const start = () => {
    setCode(randomFreeCode());
    setName("");
    setDays(7);
    setAppliesTo("all");
    setSorry(true);
    setMessage(null);
    setOpen(true);
  };

  const create = useMutation({
    mutationFn: async () => {
      const endsAt = endAfter(days);
      const res = await api.post("/admin/coupons", {
        code, count: 1, description: "", discountType: "free_delivery", discountValue: 0, maxDiscount: null,
        minOrderAmount: "", appliesTo, startsAt: null, endsAt: endsAt.toISOString(),
        maxTotalUses: "1", maxUsesPerUser: "1", firstOrderOnly: false, isPublic: false, isActive: true,
      });
      return { code: res.data.coupons[0].code as string, endsAt };
    },
    onSuccess: ({ code: saved, endsAt }) => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/coupons"] });
      setMessage({ code: saved, text: freeDeliveryMessage({ name, code: saved, endsAt, appliesTo, sorry }) });
    },
    onError: (err: any) =>
      toast({ title: "Could not create the code", description: err.response?.data?.message || err.message, variant: "destructive" }),
  });

  const copy = (text: string, what: string) => {
    navigator.clipboard?.writeText(text).then(() => toast({ title: `${what} copied` })).catch(() => {});
  };

  return (
    <>
      <button
        type="button"
        onClick={start}
        data-testid="free-delivery-code"
        className="w-full flex items-center gap-3 text-left rounded-lg bg-emerald-500/10 border border-emerald-500/30 hover:bg-emerald-500/20 p-3 transition-colors"
      >
        <Truck className="h-5 w-5 text-emerald-400 shrink-0" />
        <span>
          <span className="text-sm font-semibold block">Generate free delivery coupon</span>
          <span className="text-[11px] text-gray-400">Free delivery only, for one customer, one order</span>
        </span>
      </button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="bg-[#111827] border-white/10 text-white max-w-md max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{message ? `${message.code} is ready` : "Free delivery coupon"}</DialogTitle>
            <DialogDescription className="text-gray-400">
              {message ? "Send this message to the customer." : "Works once, then stops. Other customers don't see it."}
            </DialogDescription>
          </DialogHeader>

          {message ? (
            <div className="space-y-3">
              <p className="whitespace-pre-wrap rounded-lg bg-black/30 p-3 text-sm" data-testid="free-delivery-message">{message.text}</p>
              <div className="flex gap-2">
                <Button className="flex-1" variant="secondary" onClick={() => copy(message.text, "Message")}>
                  <Copy className="h-4 w-4 mr-1" /> Copy message
                </Button>
                <Button className="flex-1 bg-emerald-600 hover:bg-emerald-700" asChild>
                  <a href={`https://wa.me/?text=${encodeURIComponent(message.text)}`} target="_blank" rel="noreferrer">
                    <MessageCircle className="h-4 w-4 mr-1" /> WhatsApp
                  </a>
                </Button>
              </div>
            </div>
          ) : (
            <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); create.mutate(); }}>
              <div className="space-y-1">
                <Label htmlFor="fd-code" className="text-gray-300 text-xs">Code (change it if you like)</Label>
                <Input id="fd-code" value={code} onChange={(e) => setCode(normalizeCouponCode(e.target.value))} maxLength={30} required className={`font-mono uppercase ${inputClass}`} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="fd-name" className="text-gray-300 text-xs">Customer name for the message (optional)</Label>
                <Input id="fd-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} className={inputClass} />
              </div>
              <Choice label="Valid for" value={days} onChange={setDays} options={VALID_DAYS.map((d) => ({ value: d, label: `${d} days` }))} />
              <Choice label="Works on" value={appliesTo} onChange={setAppliesTo}
                options={[{ value: "all", label: "All orders" }, { value: "food", label: "Food" }, { value: "grocery", label: "Grocery" }]} />
              <Choice label="Message" value={sorry} onChange={setSorry} options={[{ value: true, label: "Sorry" }, { value: false, label: "Thank you" }]} />
              <Button type="submit" className="w-full bg-emerald-600 hover:bg-emerald-700" disabled={create.isPending || !COUPON_CODE_PATTERN.test(code)}>
                {create.isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                Generate coupon
              </Button>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

function Choice<T extends string | number | boolean>({ label, value, onChange, options }: {
  label: string; value: T; onChange: (v: T) => void; options: { value: T; label: string }[];
}) {
  return (
    <div className="space-y-1">
      <Label className="text-gray-300 text-xs">{label}</Label>
      <div className="flex gap-1 p-1 rounded-lg bg-white/5 border border-white/10">
        {options.map((o) => (
          <button key={o.label} type="button" aria-pressed={value === o.value} onClick={() => onChange(o.value)}
            className={`flex-1 rounded-md px-2 py-1.5 text-sm font-medium transition-colors ${value === o.value ? "bg-emerald-600 text-white" : "text-gray-400 hover:text-white"}`}>
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}
