// Applies supabase/schema.sql to the database in DATABASE_URL.
//   npm run db:schema
// (Same as pasting the file into the Supabase SQL Editor.) It drops and recreates every table.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { sql } from "../lib/db";

async function main() {
  await sql.unsafe(readFileSync(join(process.cwd(), "supabase/schema.sql"), "utf8"));
  console.log("schema applied");
  await sql.end();
}
main().catch(e => { console.error(e); process.exit(1); });
