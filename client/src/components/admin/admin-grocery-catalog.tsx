import { GMART_HOURS_TEXT, isGmartUnderMaintenance, isWithinGmartHours } from "@shared/gmart-hours";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import api from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/hooks/use-toast";
import { ShoppingBasket, RefreshCw } from "lucide-react";
import AdminGroceryPhotoReview from "./admin-grocery-photo-review";

type SyncResult = {
  dryRun: boolean;
  inSheet: number;
  updated: number;
  added: number;
  removed: number;
  withNewPhoto: number;
};

// Grocery open/close switch + one-tap sync of the store's stock sheet
// (server/data/grocery-catalog.json) into the live product list.
export default function AdminGroceryCatalog() {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [preview, setPreview] = useState<SyncResult | null>(null);
  const [busy, setBusy] = useState(false);

  const { data: status } = useQuery<{ servicesEnabled: boolean; groceryEnabled: boolean }>({
    queryKey: ["/api/admin/platform-status"],
    queryFn: async () => (await api.get("/admin/platform-status")).data,
  });
  const open = status?.groceryEnabled === true;

  const toggle = async (next: boolean) => {
    try {
      await api.put("/admin/platform-status", { groceryEnabled: next });
      qc.invalidateQueries({ queryKey: ["/api/admin/platform-status"] });
      toast({ title: next ? "Grocery is OPEN" : "Grocery is CLOSED" });
    } catch (e: any) {
      toast({ title: "Could not change grocery status", description: e?.message, variant: "destructive" });
    }
  };

  const sync = async (dryRun: boolean) => {
    setBusy(true);
    try {
      if (dryRun) {
        const { data } = await api.post("/admin/grocery/sync-catalog?dryRun=1");
        setPreview(data);
        return;
      }
      // A real run works in the background on the server: start it, then check every 3 s.
      await api.post("/admin/grocery/sync-catalog");
      for (let i = 0; i < 200; i++) {
        await new Promise((r) => setTimeout(r, 3000));
        const { data: job } = await api.get("/admin/grocery/sync-catalog");
        if (job.running) continue;
        if (job.error) throw new Error(job.error);
        const data: SyncResult = job.result;
        setPreview(null);
        toast({
          title: "Grocery catalog updated",
          description: `${data.updated} updated, ${data.added} added, ${data.removed} removed`,
        });
        return;
      }
      throw new Error("Still running. Check again in a few minutes.");
    } catch (e: any) {
      toast({ title: "Sync failed", description: e?.response?.data?.message || e?.message, variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-2xl border border-white/10 bg-white/5 p-5 space-y-4">
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl flex items-center justify-center bg-green-500/20">
            <ShoppingBasket className="h-6 w-6 text-green-400" />
          </div>
          <div>
            <h3 className="text-base font-bold">Grocery (G-Mart)</h3>
            <p className={`text-sm font-medium ${open ? "text-emerald-400" : "text-red-400"}`}>
              {open ? "🟢 Grocery is OPEN" : "🔴 Grocery is CLOSED"}
            </p>
            <p className="text-xs text-gray-400">
              {isGmartUnderMaintenance() && <span className="block font-semibold text-amber-400">Under maintenance: no orders until Monday 9 AM, then opens by itself.</span>}
              Orders open and close by themselves: {GMART_HOURS_TEXT} daily.{open && !isWithinGmartHours() ? " Closed for the night now." : ""}
            </p>
          </div>
        </div>
        <Switch
          checked={open}
          onCheckedChange={toggle}
          className="data-[state=checked]:bg-emerald-500 data-[state=unchecked]:bg-red-500"
        />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="secondary" disabled={busy} onClick={() => sync(true)}>
          <RefreshCw className={`h-4 w-4 mr-2 ${busy ? "animate-spin" : ""}`} />
          Check new stock list
        </Button>
        {preview && (
          <Button size="sm" disabled={busy} onClick={() => sync(false)} className="bg-emerald-600 hover:bg-emerald-700">
            {busy ? "Applying… keep this page open" : "Apply to app"}
          </Button>
        )}
      </div>

      {preview && (
        <div className="text-sm text-gray-300 grid grid-cols-2 gap-1">
          <span>Products in list</span><b>{preview.inSheet}</b>
          <span>Will update (changed)</span><b>{preview.updated}</b>
          <span>New products</span><b>{preview.added}</b>
          <span>New photos</span><b>{preview.withNewPhoto}</b>
          <span>Old products deleted (not in list)</span><b>{preview.removed}</b>
        </div>
      )}

      <AdminGroceryPhotoReview />
    </div>
  );
}
