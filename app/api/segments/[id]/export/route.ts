import { sql } from "@/lib/db";
import { sanitize } from "@/lib/criteria";

export const dynamic = "force-dynamic";

// CSV of the segment AS IT IS NOW (the rule is re-run), with only the fields a campaign needs:
// who (id + first name for the greeting), where to send it (the one consented channel),
// and what to say (favourite category, the product that runs out and when).
// Not exported on purpose: last name, city, phone/email of the other channel, spend, skin type, history.
export async function GET(_req: Request, ctx: RouteContext<"/api/segments/[id]/export">) {
  const { id } = await ctx.params;
  if (!/^\d+$/.test(id)) return new Response("not found", { status: 404 });
  const [seg] = await sql`select * from segment where segment_id = ${Number(id)}`;
  if (!seg) return new Response("not found", { status: 404 });
  const c = sanitize(seg.criteria);
  const rows = await sql`
    select contact_id, first_name, ${c.channel === "sms" ? sql`phone_norm` : sql`email_norm`} as address,
           favourite_category, last_repl_category, replenish_due
    from segment_members(${sql.json(c)}) order by contact_id`;
  const esc = (v: unknown) => { const s = v == null ? "" : v instanceof Date ? v.toISOString().slice(0, 10) : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const header = ["contact_id", "first_name", c.channel === "sms" ? "phone" : "email", "favourite_category", "replenish_category", "replenish_due"];
  const body = [header.join(","), ...rows.map(r => [r.contact_id, r.first_name, r.address, r.favourite_category, r.last_repl_category, r.replenish_due].map(esc).join(","))].join("\n") + "\n";
  const file = `${String(seg.name).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}.csv`;
  return new Response(body, {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${file}"` },
  });
}
