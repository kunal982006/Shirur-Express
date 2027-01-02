// G-Mart takes orders only between these times, every day (India time). The admin and store
// switches can still close it earlier; they can't open it outside these hours.
export const GMART_OPEN_HOUR = 9; // 9 AM
export const GMART_CLOSE_HOUR = 22; // 10 PM
export const GMART_HOURS_TEXT = "9 AM to 10 PM";

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

export function isWithinGmartHours(now: number = Date.now()): boolean {
  const hour = new Date(now + IST_OFFSET_MS).getUTCHours();
  return hour >= GMART_OPEN_HOUR && hour < GMART_CLOSE_HOUR;
}

// Product listing work: G-Mart takes no orders until this time, then opens by itself.
export const GMART_MAINTENANCE_UNTIL = new Date("2027-01-04T09:00:00+05:30"); // Monday, 9 AM
export const GMART_MAINTENANCE_TEXT = "Grocery is under maintenance while we update our products. It will be live on Monday morning at 9 AM.";
export const isGmartUnderMaintenance = (now: number = Date.now()) => now < GMART_MAINTENANCE_UNTIL.getTime();
