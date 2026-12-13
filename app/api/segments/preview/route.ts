import { sql } from "@/lib/db";
import { sanitize } from "@/lib/criteria";

export const dynamic = "force-dynamic";

// Live count for the builder: runs the rule, returns how many people match right now.
export async function POST(req: Request) {
  const criteria = sanitize(await req.json().catch(() => ({})));
  const [{ n }] = await sql`select count(*)::int n from segment_members(${sql.json(criteria)})`;
  const sample = await sql`
    select contact_id, first_name, last_name, lifecycle_stage, purchases, total_spend, days_since_last_purchase
    from segment_members(${sql.json(criteria)}) order by total_spend desc limit 10`;
  const [{ all }] = await sql`select count(*)::int as all from contact_profile`;
  return Response.json({ count: n, total: all, criteria, sample });
}
