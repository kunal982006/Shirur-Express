// GST on food orders. Only shops with gstPercent set (today: Sangram Palace & Banquet Hall, 5%)
// charge it; every other shop on Shirur Express charges no GST.

export function gstPercentOf(provider: { gstPercent?: number | null } | null | undefined): number {
  const pct = Number(provider?.gstPercent ?? 0);
  return Number.isFinite(pct) && pct > 0 ? pct : 0;
}

export function gstNote(shopName: string, pct: number): string {
  return `${shopName} charges ${pct}% GST on food. Other restaurants on Shirur Express don't charge GST.`;
}
