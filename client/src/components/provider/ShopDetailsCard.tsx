// "Shop details" in a partner's Profile Settings: the shop's description and its exact map
// location. Customers' distance and delivery time are worked out from this location, so a
// partner can fix it themselves: from the phone's GPS while standing at the shop, by searching
// or tapping the map, or by pasting coordinates from Google Maps.
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Loader2, LocateFixed, MapPin, Save, Store } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { LocationPicker } from "@/components/location-picker";
import { useToast } from "@/hooks/use-toast";
import api from "@/lib/api";

type Coords = { lat: number; lng: number };

interface ShopDetailsCardProps {
  provider: {
    userId: string;
    businessName: string;
    description?: string | null;
    latitude?: string | number | null;
    longitude?: string | number | null;
  };
}

const MAX_DESCRIPTION = 500;

function savedCoords(p: ShopDetailsCardProps["provider"]): Coords | null {
  const lat = Number(p.latitude);
  const lng = Number(p.longitude);
  return p.latitude != null && p.longitude != null && Number.isFinite(lat) && Number.isFinite(lng) && (lat || lng) ? { lat, lng } : null;
}

// "18.82403, 74.37692" as copied from a Google Maps pin.
function parseCoords(text: string): Coords | null {
  const m = text.match(/(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)/);
  return m ? { lat: Number(m[1]), lng: Number(m[2]) } : null;
}

export function ShopDetailsCard({ provider }: ShopDetailsCardProps) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const saved = savedCoords(provider);

  const [description, setDescription] = useState(provider.description || "");
  const [pin, setPin] = useState<Coords | null>(null);
  const [pasted, setPasted] = useState("");
  // Re-mounts the map: centred on a pasted pin, or straight into GPS for "I'm at the shop".
  const [mapKey, setMapKey] = useState(0);
  const [autoLocate, setAutoLocate] = useState(false);

  const save = useMutation({
    mutationFn: (body: Record<string, unknown>) => api.patch("/provider/profile", body).then((r) => r.data),
    onSuccess: (_data, body) => {
      queryClient.invalidateQueries({ queryKey: ["providerProfile", provider.userId] });
      if ("latitude" in body) {
        setPin(null);
        toast({ title: "Location saved", description: "Customers will now see the right distance to your shop." });
      } else {
        toast({ title: "Description saved" });
      }
    },
    onError: (error: any) => {
      toast({ title: "Couldn't save", description: error.response?.data?.message || error.message, variant: "destructive" });
    },
  });

  const useGps = () => {
    setAutoLocate(true);
    setMapKey((k) => k + 1);
  };

  const usePasted = () => {
    const coords = parseCoords(pasted);
    if (!coords) {
      toast({ title: "Couldn't read that", description: "Paste numbers like 18.82403, 74.37692", variant: "destructive" });
      return;
    }
    setPin(coords);
    setAutoLocate(false);
    setMapKey((k) => k + 1);
  };

  const descriptionChanged = description.trim() !== (provider.description || "").trim();

  return (
    <Card className="border-none shadow-md overflow-hidden bg-card">
      <CardHeader className="bg-gradient-to-r from-primary/10 to-primary/5 border-b pb-6">
        <CardTitle className="text-xl flex items-center gap-2">
          <Store className="w-5 h-5 text-primary" />
          Shop details
        </CardTitle>
        <CardDescription>What customers read about {provider.businessName}, and where your shop is on the map.</CardDescription>
      </CardHeader>
      <CardContent className="pt-6 space-y-8">
        {/* Description */}
        <div className="space-y-2">
          <label htmlFor="shop-description" className="text-sm font-semibold">Description</label>
          <Textarea
            id="shop-description"
            value={description}
            onChange={(e) => setDescription(e.target.value.slice(0, MAX_DESCRIPTION))}
            placeholder="e.g. Famous for Chicken Dum Biryani since 2015. Fresh, home-style food near CT Bora College."
            rows={4}
          />
          <div className="flex items-center justify-between">
            <span className="text-xs text-muted-foreground">{description.length}/{MAX_DESCRIPTION}</span>
            <Button
              size="sm"
              disabled={!descriptionChanged || save.isPending}
              onClick={() => save.mutate({ description })}
            >
              {save.isPending && !pin ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
              Save description
            </Button>
          </div>
        </div>

        {/* Location */}
        <div className="space-y-3">
          <div>
            <p className="text-sm font-semibold flex items-center gap-1.5"><MapPin className="h-4 w-4 text-primary" /> Shop location</p>
            <p className="text-xs text-muted-foreground mt-0.5">
              {saved
                ? `Saved: ${saved.lat.toFixed(5)}, ${saved.lng.toFixed(5)}. Customers see distance and delivery time from here.`
                : "Not set yet. Customers can't see how far your shop is until you set it."}
            </p>
          </div>

          <Button type="button" variant="outline" className="w-full h-11" onClick={useGps}>
            <LocateFixed className="mr-2 h-4 w-4" /> I'm at my shop: use my current location
          </Button>

          <p className="text-xs text-muted-foreground">Or search for your shop / tap exactly on it on the map:</p>
          <LocationPicker
            key={mapKey}
            initialPosition={pin || saved || undefined}
            autoLocate={autoLocate}
            mapHeight={260}
            onAddressSelect={(_address, coords) => setPin(coords)}
          />

          <div className="flex gap-2">
            <Input
              value={pasted}
              onChange={(e) => setPasted(e.target.value)}
              placeholder="Or paste from Google Maps: 18.82403, 74.37692"
              className="text-sm"
            />
            <Button type="button" variant="secondary" disabled={!pasted.trim()} onClick={usePasted}>Use</Button>
          </div>

          <Button
            className="w-full h-11"
            disabled={!pin || save.isPending}
            onClick={() => pin && save.mutate({ latitude: pin.lat, longitude: pin.lng })}
          >
            {save.isPending && pin ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
            {pin ? `Save this location (${pin.lat.toFixed(5)}, ${pin.lng.toFixed(5)})` : "Move the pin to your shop to save"}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
