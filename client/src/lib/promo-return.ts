// A checkout banner opened a service page: its back arrow should bring the customer
// straight back to the checkout (the cart is still there), not to the home page.
const KEY = "promo-return";

export function markReturnToCheckout(landing: string) {
  try { sessionStorage.setItem(KEY, JSON.stringify({ landing, to: "/checkout" })); } catch { /* storage unavailable */ }
}

/** Where back should go from this page, if the page was opened from a checkout banner. */
export function takePromoReturn(location: string): string | null {
  try {
    const saved = JSON.parse(sessionStorage.getItem(KEY) || "null");
    if (!saved) return null;
    // /beauty opens the parlour page /beauty/<id> straight away
    const onLanding = location === saved.landing || (saved.landing === "/beauty" && location.startsWith("/beauty/"));
    if (!onLanding) return null;
    sessionStorage.removeItem(KEY);
    return saved.to;
  } catch {
    return null;
  }
}

export function clearPromoReturn() {
  try { sessionStorage.removeItem(KEY); } catch { /* storage unavailable */ }
}
