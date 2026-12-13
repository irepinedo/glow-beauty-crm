import Link from "next/link";
import { notFound } from "next/navigation";
import { sql } from "@/lib/db";
import { describe, sanitize } from "@/lib/criteria";
import { date, eur, fullName } from "@/lib/format";
import { Stage } from "../../components";

export default async function SegmentPage({ params }: PageProps<"/segments/[id]">) {
  const { id } = await params;
  if (!/^\d+$/.test(id)) notFound();
  const [seg] = await sql`select * from segment where segment_id = ${Number(id)}`;
  if (!seg) notFound();
  const c = sanitize(seg.criteria);
  const members = await sql`select * from segment_members(${sql.json(c)}) order by total_spend desc`;
  const [{ all }] = await sql`select count(*)::int as all from contact_profile`;

  return (
    <div className="space-y-6">
      <div>
        <Link href="/segments" className="text-sm muted hover:underline">← Segments</Link>
        <h1 className="h1 mt-1">{seg.name}</h1>
        {seg.description && <p className="mt-1 max-w-3xl text-stone-700">{seg.description}</p>}
      </div>
      <div className="grid gap-4 md:grid-cols-[1fr_260px]">
        <div className="card">
          <h2 className="h2">Stored definition (this is all that is saved)</h2>
          <p className="mb-3 text-sm">{describe(c)}</p>
          <pre className="mono overflow-x-auto rounded bg-stone-100 p-3 text-xs">{JSON.stringify(seg.criteria, null, 2)}</pre>
          <p className="mt-2 text-xs muted">Saved {date(seg.created_at)}. Opening this page re-ran the rule against today’s data.</p>
        </div>
        <div className="card">
          <div className="text-sm muted">People now</div>
          <div className="text-4xl font-semibold tabular-nums">{members.length}</div>
          <div className="text-xs muted">of {all} contacts</div>
          <a href={`/api/segments/${id}/export`} className="mt-4 block rounded bg-pink-700 px-3 py-1.5 text-center text-sm font-medium text-white">Download CSV ({members.length} rows)</a>
          <Link href={`/segments?load=${id}`} className="mt-2 block text-center text-sm link">Open in builder</Link>
          <p className="mt-3 text-xs muted">The CSV holds only: id, first name, the {c.channel === "sms" ? "phone" : "email"}, favourite category and the product that runs out. Nothing else leaves the CRM.</p>
        </div>
      </div>
      <div className="card overflow-x-auto p-0">
        <table className="tbl">
          <thead><tr><th>ID</th><th>Name</th><th>Stage</th><th className="num">Purchases</th><th className="num">Spend</th><th className="num">Days since</th><th>Favourite</th><th>Replenish due</th></tr></thead>
          <tbody>
            {members.map(m => (
              <tr key={m.contact_id}>
                <td className="mono"><Link className="link" href={`/contacts/${m.contact_id}`}>#{m.contact_id}</Link></td>
                <td>{fullName(m)}</td>
                <td><Stage stage={m.lifecycle_stage} /></td>
                <td className="num">{m.purchases}</td>
                <td className="num">{eur(m.total_spend)}</td>
                <td className="num">{m.days_since_last_purchase ?? "—"}</td>
                <td>{m.favourite_category ?? "—"}</td>
                <td>{m.replenish_due ? `${date(m.replenish_due)} · ${m.last_repl_category}` : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
