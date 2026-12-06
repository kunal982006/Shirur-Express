// A share link (/s/food/<id>, /s/street/<id>, /s/beauty/<parlor>/<service>) opened inside the app:
// the app shows its own copy of the website, so this page finds the dish and goes straight to it.
import { useEffect } from "react";
import { useLocation, useRoute } from "wouter";
import { Loader2 } from "lucide-react";
import api from "@/lib/api";

export default function ShareRedirect() {
  const [, navigate] = useLocation();
  const [isBeauty, beauty] = useRoute("/s/beauty/:parlorId/:serviceId");
  const [, item] = useRoute("/s/:kind/:id");

  useEffect(() => {
    if (isBeauty && beauty) {
      navigate(`/beauty/${beauty.parlorId}?service=${encodeURIComponent(beauty.serviceId)}`, { replace: true });
      return;
    }
    if (!item) return;
    api.get(`/share-target/${encodeURIComponent(item.kind)}/${encodeURIComponent(item.id)}`)
      .then((r) => navigate(r.data?.path || "/", { replace: true }))
      .catch(() => navigate("/", { replace: true }));
  }, [isBeauty, beauty?.parlorId, beauty?.serviceId, item?.kind, item?.id, navigate]);

  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 text-muted-foreground">
      <Loader2 className="h-8 w-8 animate-spin text-primary" />
      <p className="text-sm">Opening…</p>
    </div>
  );
}
