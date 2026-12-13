import { sql } from "@/lib/db";
import { sanitize } from "@/lib/criteria";

export const dynamic = "force-dynamic";

// Saving a segment saves the DEFINITION, never the list of people.
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const name = typeof body.name === "string" ? body.name.trim().slice(0, 120) : "";
  if (!name) return Response.json({ error: "A segment needs a name" }, { status: 400 });
  const criteria = sanitize(body.criteria);
  const description = typeof body.description === "string" ? body.description.slice(0, 500) : null;
  const [s] = await sql`insert into segment (name, description, criteria) values (${name}, ${description}, ${sql.json(criteria)}) returning segment_id`;
  return Response.json({ segment_id: s.segment_id });
}
