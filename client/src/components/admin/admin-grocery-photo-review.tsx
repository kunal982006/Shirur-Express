import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import api from "@/lib/api";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { Check, ExternalLink, ImageIcon, Loader2, X } from "lucide-react";

type Candidate = {
  source: string;
  title: string;
  brands: string;
  quantity: string;
  imageUrl: string;
  link: string;
  score: number;
  size: "same" | "different" | "unknown";
};
type PendingProduct = {
  key: string;
  productId: string;
  name: string;
  category: string | null;
  uom: string | null;
  price: string;
  currentImage: string | null;
  candidates: Candidate[];
};
type ReviewData = { total: number; pending: PendingProduct[]; accepted: number; skipped: number };

const QUERY_KEY = ["/api/admin/grocery/photo-review"];

// One product at a time: pick the photo that shows exactly this product, or skip.
// Photos come from Open Food / Beauty / Products Facts (CC BY-SA).
export default function AdminGroceryPhotoReview() {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState<string | null>(null);
  const [done, setDone] = useState<Set<string>>(new Set());

  const { data, isLoading } = useQuery<ReviewData>({
    queryKey: QUERY_KEY,
    queryFn: async () => (await api.get("/admin/grocery/photo-review")).data,
  });

  const pending = (data?.pending || []).filter((p) => !done.has(p.key));
  const current = pending[0];

  const decide = async (product: PendingProduct, imageUrl: string | null) => {
    setSaving(imageUrl ?? "skip");
    try {
      await api.post("/admin/grocery/photo-review", { key: product.key, productId: product.productId, imageUrl });
      setDone((prev) => new Set(prev).add(product.key));
      if (imageUrl) toast({ title: "Photo added", description: product.name });
    } catch (e: any) {
      toast({ title: "Could not save", description: e?.response?.data?.message || e?.message, variant: "destructive" });
    } finally {
      setSaving(null);
    }
  };

  const close = () => {
    setOpen(false);
    setDone(new Set());
    qc.invalidateQueries({ queryKey: QUERY_KEY });
  };

  if (isLoading || !data) return null;
  if (!data.total) return null;

  if (!open) {
    return (
      <div className="flex flex-wrap items-center gap-3 border-t border-white/10 pt-4">
        <Button size="sm" variant="secondary" onClick={() => setOpen(true)} disabled={!pending.length}>
          <ImageIcon className="h-4 w-4 mr-2" />
          Review photo matches ({pending.length})
        </Button>
        <span className="text-xs text-gray-400">
          {data.accepted} added · {data.skipped} skipped
        </span>
      </div>
    );
  }

  return (
    <div className="border-t border-white/10 pt-4 space-y-4">
      <div className="flex items-center justify-between">
        <h4 className="font-semibold">Review photo matches</h4>
        <div className="flex items-center gap-3">
          <span className="text-xs text-gray-400">{pending.length} left</span>
          <Button size="sm" variant="ghost" onClick={close}>
            Close
          </Button>
        </div>
      </div>

      {!current ? (
        <p className="text-sm text-gray-300">All matches reviewed. 🎉</p>
      ) : (
        <>
          <div className="flex items-center gap-3 rounded-xl bg-white/5 p-3">
            {current.currentImage && (
              <img src={current.currentImage} alt="" className="w-14 h-14 rounded-lg bg-white object-contain" />
            )}
            <div className="min-w-0">
              <p className="font-bold truncate">{current.name}</p>
              <p className="text-xs text-gray-400">
                {[current.category, current.uom, current.price && `₹${current.price}`].filter(Boolean).join(" · ")}
              </p>
            </div>
          </div>

          <p className="text-xs text-gray-400">
            Pick a photo only if it is exactly this product (same brand, variant and pack). Otherwise tap “None match”.
          </p>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {current.candidates.map((c) => (
              <div key={c.imageUrl} className="rounded-xl border border-white/10 bg-white/5 p-2 flex flex-col gap-2">
                <div className="aspect-square rounded-lg bg-white flex items-center justify-center overflow-hidden">
                  <img src={c.imageUrl} alt={c.title} loading="lazy" className="max-w-full max-h-full object-contain" />
                </div>
                <div className="text-xs space-y-0.5 flex-1">
                  <p className="font-medium line-clamp-2">{[c.brands, c.title].filter(Boolean).join(" – ") || "Untitled"}</p>
                  {c.quantity && <p className="text-gray-400">{c.quantity}</p>}
                  <p
                    className={
                      c.size === "same" ? "text-emerald-400" : c.size === "different" ? "text-amber-400" : "text-gray-500"
                    }
                  >
                    {c.size === "same" ? "Same size" : c.size === "different" ? "Different size" : "Size not known"}
                  </p>
                  <a href={c.link} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-gray-400 hover:text-white">
                    {c.source} <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
                <Button
                  size="sm"
                  disabled={!!saving}
                  onClick={() => decide(current, c.imageUrl)}
                  className="bg-emerald-600 hover:bg-emerald-700"
                >
                  {saving === c.imageUrl ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4 mr-1" />}
                  Use this
                </Button>
              </div>
            ))}
          </div>

          <Button size="sm" variant="outline" disabled={!!saving} onClick={() => decide(current, null)}>
            {saving === "skip" ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <X className="h-4 w-4 mr-2" />}
            None match – skip
          </Button>
        </>
      )}
    </div>
  );
}
