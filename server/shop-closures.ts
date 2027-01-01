// Shops closed for a while: each row says when a closed shop opens again on its own.
import { pool } from "./db";

const CHECK_EVERY_MS = 30_000;

const ensureTable = () => pool.query(`
  CREATE TABLE IF NOT EXISTS shop_closures (
    provider_id TEXT PRIMARY KEY,
    reopen_at TIMESTAMPTZ NOT NULL
  )`);

/** Closes a shop now; it opens again at `reopenAt`. Does nothing if that time has passed. */
export async function closeShopUntil(providerId: string, reopenAt: Date) {
  await ensureTable();
  const { rowCount } = await pool.query(
    `WITH closed AS (
       UPDATE service_providers SET is_available = false WHERE id = $1 AND $2::timestamptz > NOW() RETURNING id
     )
     INSERT INTO shop_closures (provider_id, reopen_at) SELECT id, $2::timestamptz FROM closed
     ON CONFLICT (provider_id) DO UPDATE SET reopen_at = EXCLUDED.reopen_at`,
    [providerId, reopenAt.toISOString()]);
  console.log(`[Shop closure] ${providerId}: ${rowCount ? `closed until ${reopenAt.toISOString()}` : "not closed (unknown shop or time passed)"}`);
}

/** The shop used its own open/close switch: that decides from now on. */
export async function forgetShopClosure(providerId: string) {
  await pool.query(`DELETE FROM shop_closures WHERE provider_id = $1`, [providerId]);
}

/** Opens every shop whose time has come. */
export async function reopenDueShops(): Promise<string[]> {
  const { rows } = await pool.query(
    `WITH due AS (DELETE FROM shop_closures WHERE reopen_at <= NOW() RETURNING provider_id)
     UPDATE service_providers p SET is_available = true FROM due WHERE p.id = due.provider_id RETURNING p.id`);
  return rows.map((r: any) => r.id);
}

export async function startShopReopening(onReopened: () => void) {
  await ensureTable();
  const check = async () => {
    try {
      const ids = await reopenDueShops();
      if (!ids.length) return;
      onReopened();
      console.log(`[Shop closure] open again: ${ids.join(", ")}`);
    } catch (e: any) {
      console.error("[Shop closure] check failed:", e?.message);
    }
  };
  await check();
  setInterval(check, CHECK_EVERY_MS).unref();
}
