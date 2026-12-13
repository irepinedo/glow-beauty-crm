// Loads the CSV files in /data into the raw source tables, exactly as they are.
//   npm run load
// Idempotent: (source_file, source_line) is unique, so running it twice inserts nothing new.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { sql } from "../lib/db";
import { parseCsv } from "../lib/csv";

const SOURCES = [
  { file: "online_orders.csv", table: "source_online_orders" },
  { file: "pos_tickets.csv", table: "source_pos_tickets" },
  { file: "loyalty_signups.csv", table: "source_loyalty_signups" },
];

async function main() {
  for (const s of SOURCES) {
    const rows = parseCsv(readFileSync(join(process.cwd(), "data", s.file), "utf8"));
    const records = rows.map((r, i) => ({ source_file: s.file, source_line: i + 1, ...r }));
    let inserted = 0;
    for (let i = 0; i < records.length; i += 500) {
      const chunk = records.slice(i, i + 500);
      const res = await sql`insert into ${sql(s.table)} ${sql(chunk)} on conflict (source_file, source_line) do nothing`;
      inserted += res.count;
    }
    const [{ n }] = await sql`select count(*)::int as n from ${sql(s.table)}`;
    console.log(`${s.table}: ${rows.length} rows in file, ${inserted} inserted now, ${n} in table`);
  }
  const cat = parseCsv(readFileSync(join(process.cwd(), "data", "product_catalog.csv"), "utf8"))
    .map(r => ({ ...r, price_eur: Number(r.price_eur), replenish_days: r.replenish_days === "" ? null : Number(r.replenish_days) }));
  await sql`insert into product_catalog ${sql(cat)} on conflict (sku) do update set
    product = excluded.product, category = excluded.category, price_eur = excluded.price_eur, replenish_days = excluded.replenish_days`;
  console.log(`product_catalog: ${cat.length} products`);
  await sql.end();
}
main().catch(e => { console.error(e); process.exit(1); });
