// server/preview-card-plus-15.ts
// Read-only preview of the Dec 12 2026 change (restaurant prices card +12% -> +15%).
// Lists every dish the migration would raise, by restaurant, with old and new price.
// Changes nothing. Meant for before the server runs the change: afterwards, dishes
// without a card price would show up again. Run: npx dotenv -- tsx server/preview-card-plus-15.ts

import "dotenv/config";
import { pool } from "./db";
import { CARD_PLUS_15_PLAN_SQL } from "./data-migrations";

async function main() {
  const { rows } = await pool.query(`${CARD_PLUS_15_PLAN_SQL} ORDER BY business_name, name`);
  let shop = "";
  for (const r of rows) {
    if (r.business_name !== shop) {
      shop = r.business_name;
      console.log(`\n${shop}`);
    }
    const basis = r.from_card ? `card ₹${Number(r.card)}` : "no card price";
    console.log(`  ${r.name}: ₹${Number(r.old_price)} -> ₹${Number(r.new_price)} (${basis})`);
  }
  console.log(`\n${rows.length} dishes would be raised.`);
  await pool.end();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
