/**
 * True on basic Android phones (little RAM / few CPU cores) or when the user
 * asked to save data. Decorative animations are skipped there so the app stays
 * smooth.
 *
 * Only Chrome / Android WebView report the phone's RAM (deviceMemory). Safari on
 * iPhone does not, and it reports a capped core count (often 4) even on fast
 * iPhones, so without deviceMemory the core count is not trusted.
 */
export function isLowEndDevice(): boolean {
  if (typeof navigator === "undefined") return false;
  const nav = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
  if (nav.connection?.saveData) return true;
  if (typeof nav.deviceMemory !== "number") return false; // iPhone / Safari: capable enough
  if (nav.deviceMemory <= 3) return true;
  if (typeof nav.hardwareConcurrency === "number" && nav.hardwareConcurrency > 0 && nav.hardwareConcurrency <= 4) return true;
  return false;
}
