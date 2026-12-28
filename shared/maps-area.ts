// Shirur and the villages around it. A shop pinned outside this box is almost always the wrong place.
const AREA = { minLat: 18.4, maxLat: 19.3, minLng: 73.9, maxLng: 74.9 };

/** Returns the position, or throws a readable error when it is outside our area. */
export function inShirurArea(loc: { lat: number; lng: number }): { lat: number; lng: number } {
  if (loc.lat < AREA.minLat || loc.lat > AREA.maxLat || loc.lng < AREA.minLng || loc.lng > AREA.maxLng) {
    throw new Error(`That link points outside Shirur (${loc.lat.toFixed(5)}, ${loc.lng.toFixed(5)}). Check it's the right place.`);
  }
  return loc;
}
