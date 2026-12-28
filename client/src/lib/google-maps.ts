export async function loadGoogleMaps(): Promise<void> {
  if (window.google?.maps) {
    return Promise.resolve();
  }

  const existingScript = document.querySelector(`script[src*="maps.googleapis.com"]`);
  if (existingScript) {
    return new Promise((resolve, reject) => {
      existingScript.addEventListener('load', () => resolve());
      existingScript.addEventListener('error', () => reject(new Error("Failed to load Google Maps script")));
    });
  }

  return new Promise((resolve, reject) => {
    window.initGoogleMapsCallback = () => {
      resolve();
      delete window.initGoogleMapsCallback;
    };

    const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY;
    if (!apiKey) {
      reject(new Error("VITE_GOOGLE_MAPS_API_KEY is not defined"));
      return;
    }

    const script = document.createElement('script');
    script.src = `https://maps.googleapis.com/maps/api/js?key=${apiKey}&libraries=places&callback=initGoogleMapsCallback`;
    script.async = true;
    script.defer = true;
    script.onerror = () => reject(new Error("Failed to script load Google Maps"));
    document.head.appendChild(script);
  });
}

export async function reverseGeocode(lat: number, lng: number): Promise<string | null> {
  await loadGoogleMaps();
  
  return new Promise((resolve, reject) => {
    const geocoder = new window.google.maps.Geocoder();
    geocoder.geocode({ location: { lat, lng } }, (results, status) => {
      if (status === window.google.maps.GeocoderStatus.OK && results && results[0]) {
        resolve(pickBestAddress(results));
      } else {
        console.error("Geocoder failed due to:", status);
        reject(new Error(`Geocoding failed: ${status}`));
      }
    });
  });
}

// Google often ranks a plus code ("R999+FHG, Shirur") or a vague area first.
// Prefer the most specific real address and strip any leading plus code.
const PREFERRED_TYPES = ["street_address", "premise", "subpremise", "establishment", "point_of_interest", "route", "neighborhood", "sublocality_level_2", "sublocality_level_1", "sublocality"];
const PLUS_CODE_PREFIX = /^[A-Z0-9]{4,8}\+[A-Z0-9]{2,3},?\s*/;

export function pickBestAddress(results: google.maps.GeocoderResult[]): string {
  const real = results.filter((result) => !result.types.includes("plus_code"));
  const best =
    PREFERRED_TYPES.map((type) => real.find((result) => result.types.includes(type))).find(Boolean) ||
    real[0] ||
    results[0];
  return best.formatted_address.replace(PLUS_CODE_PREFIX, "") || best.formatted_address;
}

// Phones report a rough network fix first and a precise GPS fix a few seconds
// later. Watch briefly and keep the most accurate reading instead of the first one.
// iPhone app builds that include the native Geolocation plugin ask iOS directly.
// The web view's own location prompt is skipped then: once refused it keeps saying
// "denied" even after the customer allows location in iPhone Settings.
function nativeGeolocation(): any | null {
  const cap = (window as any).Capacitor;
  if (!cap?.isNativePlatform?.() || !cap.isPluginAvailable?.("Geolocation")) return null;
  return cap.Plugins?.Geolocation ?? null;
}

async function getNativePosition(plugin: any, maxWaitMs: number): Promise<GeolocationPosition> {
  const denied = () => Object.assign(new Error("Location permission denied"), { code: 1 });
  let status = await plugin.checkPermissions().catch(() => null);
  if (status?.location !== "granted") status = await plugin.requestPermissions({ permissions: ["location"] }).catch(() => null);
  if (status?.location !== "granted") throw denied();
  const position = await plugin.getCurrentPosition({ enableHighAccuracy: true, timeout: maxWaitMs, maximumAge: 0 });
  return position as GeolocationPosition;
}

export function getAccuratePosition(
  onUpdate?: (position: GeolocationPosition) => void,
  { targetAccuracy = 25, maxWaitMs = 8000 } = {}
): Promise<GeolocationPosition> {
  const plugin = nativeGeolocation();
  if (plugin) {
    return getNativePosition(plugin, maxWaitMs).then((position) => {
      onUpdate?.(position);
      return position;
    });
  }
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error("Geolocation not supported"));
      return;
    }
    let best: GeolocationPosition | null = null;
    let watchId = 0;
    const finish = () => {
      navigator.geolocation.clearWatch(watchId);
      clearTimeout(timer);
    };
    const timer = setTimeout(() => {
      finish();
      if (best) resolve(best);
      else reject(new Error("Location timed out"));
    }, maxWaitMs);
    watchId = navigator.geolocation.watchPosition(
      (position) => {
        if (best && position.coords.accuracy >= best.coords.accuracy) return;
        best = position;
        onUpdate?.(position);
        if (position.coords.accuracy <= targetAccuracy) {
          finish();
          resolve(position);
        }
      },
      (error) => {
        finish();
        if (best) resolve(best);
        else reject(error);
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: maxWaitMs }
    );
  });
}

/**
 * Position of a place from a Google Maps share link: its exact place id first,
 * then (exact: false) the best match for its name.
 */
export async function findPlacePosition(place: { placeId: string; name: string | null }): Promise<{ lat: number; lng: number; exact: boolean } | null> {
  await loadGoogleMaps();
  const geocoder = new window.google.maps.Geocoder();
  const places = new window.google.maps.places.PlacesService(document.createElement("div"));
  const statuses: string[] = [];
  type Found = { geometry?: { location?: google.maps.LatLng } } | null | undefined;
  const lookUp = (exact: boolean, ask: (done: (found: Found, status: string) => void) => void) =>
    new Promise<{ lat: number; lng: number; exact: boolean } | null>((resolve) => {
      ask((found, status) => {
        statuses.push(status);
        const at = found?.geometry?.location;
        resolve(at ? { lat: at.lat(), lng: at.lng(), exact } : null);
      });
    });

  const found =
    (await lookUp(true, (done) => { geocoder.geocode({ placeId: place.placeId }, (r, s) => done(r?.[0], s)).catch(() => {}); })) ||
    (await lookUp(true, (done) => places.getDetails({ placeId: place.placeId, fields: ["geometry"] }, (r, s) => done(r, s)))) ||
    (place.name &&
      (await lookUp(false, (done) =>
        places.findPlaceFromQuery(
          { query: place.name!, fields: ["geometry"], locationBias: { center: { lat: 18.8262, lng: 74.3789 }, radius: 15000 } },
          (r, s) => done(r?.[0], s),
        ))));
  if (!found && statuses.every((s) => s === "REQUEST_DENIED")) {
    throw new Error("This iPhone link needs the Geocoding API, which is switched off for our Google Maps key. For now: in Google Maps press and hold on the shop to drop a pin, copy the numbers shown (like 18.82403, 74.37692) and paste them here.");
  }
  return found || null;
}
