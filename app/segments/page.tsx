import Link from "next/link";
import { sql } from "@/lib/db";
import { describe, sanitize } from "@/lib/criteria";
import { date } from "@/lib/format";
import Builder from "./builder";

export default async function Segments({ searchParams }: PageProps<"/segments">) {
  const sp = await searchParams;
  const saved = await sql`select segment_id, name, criteria, updated_at from segment order by segment_id`;
  const counts = await Promise.all(saved.map(s => sql`select count(*)::int n from segment_members(${sql.json(sanitize(s.criteria))})`));
  const load = saved.find(s => String(s.segment_id) === sp.load);

  return (
    <div className="space-y-8">
      <div>
        <h1 className="h1">Segments</h1>
        <p className="muted text-sm">A segment is a rule that returns a live list, not a frozen file. Counts below are computed now.</p>
      </div>

      <div className="card overflow-x-auto p-0">
        <table className="tbl">
          <thead><tr><th>Saved segment</th><th>Rule</th><th className="num">People now</th><th>Saved</th><th></th></tr></thead>
          <tbody>
            {saved.map((s, i) => (
              <tr key={s.segment_id}>
                <td className="font-medium"><Link className="link" href={`/segments/${s.segment_id}`}>{s.name}</Link></td>
                <td className="text-xs muted">{describe(sanitize(s.criteria))}</td>
                <td className="num text-lg font-semibold">{counts[i][0].n}</td>
                <td className="whitespace-nowrap text-xs">{date(s.updated_at)}</td>
                <td className="whitespace-nowrap text-xs"><a className="link" href={`/api/segments/${s.segment_id}/export`}>CSV</a></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div>
        <h2 className="h2">{load ? `Builder · starting from “${load.name}”` : "Builder"}</h2>
        <Builder key={load?.segment_id ?? "new"} initial={load ? sanitize(load.criteria) : { channel: "email" }} initialName={load?.name} />
      </div>
    </div>
  );
}
