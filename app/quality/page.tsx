import Link from "next/link";
import { sql } from "@/lib/db";
import { normalisationNulls, passCounts, qualitySix, recordsAsSystemsSeeThem, unresolvedByReason } from "@/lib/stats";
import { int, pct, METHOD_LABEL } from "@/lib/format";

export default async function Quality() {
  const [q, sys, nulls, unres, p, reviews] = await Promise.all([
    qualitySix(), recordsAsSystemsSeeThem(), normalisationNulls(), unresolvedByReason(), passCounts(),
    sql`select r.review_id, r.contact_id, r.candidate_contact_id, r.reason, r.evidence,
               concat_ws(' ', a.first_name, a.last_name) a_name, concat_ws(' ', b.first_name, b.last_name) b_name
        from review_queue r join contact a on a.contact_id = r.contact_id join contact b on b.contact_id = r.candidate_contact_id
        where r.status = 'open' order by r.reason, r.review_id`,
  ]);
  const dupes = sys.total - q.total;
  const six = [
    { label: "Contacts with a usable email", n: q.usable_email, d: q.total, dl: "contacts", why: "Caps every email audience we will ever build.",
      act: "Capture emails at the till in exchange for the digital receipt." },
    { label: "Contacts with consent (email or SMS)", n: q.any_consent, d: q.total, dl: "contacts", why: `The legal ceiling. Email ${int(q.consent_email)} · SMS ${int(q.consent_sms)}.`,
      act: "Ask on the loyalty form for both channels, dated, every time." },
    { label: "Duplicates found and merged", n: dupes, d: sys.total, dl: "customer records in the three systems", why: `${int(sys.total)} records collapse into ${int(q.total)} people; ${int(q.merged_ids)} of them were two identities joined by phone.`,
      act: "Stop counting “customers” per system in reporting." },
    { label: "Source rows left unresolved", n: q.unresolved, d: q.sourceRows, dl: "source rows", why: "What we still cannot attach to anybody. Mostly anonymous till tickets.",
      act: "Ask for the card or a phone at the till." },
    { label: "No interaction in 24 months", n: q.stale_24m, d: q.total, dl: "contacts", why: "Stale base: stored, probably gone.",
      act: "Last-chance reactivation, then stop mailing them." },
    { label: "Reachable on no channel", n: q.unreachable, d: q.total, dl: "contacts", why: "No consent, or consent with no usable address. Kept for analysis, unusable for marketing.",
      act: "Re-permission at the next store visit." },
  ];

  return (
    <div className="space-y-8">
      <div>
        <h1 className="h1">Data quality</h1>
        <p className="muted text-sm">Six numbers from live queries, each with its denominator. The SQL is in <code>supabase/quality.sql</code> and <code>lib/stats.ts</code>.</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {six.map(s => (
          <div key={s.label} className="card">
            <div className="text-sm muted">{s.label}</div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="text-3xl font-semibold tabular-nums">{pct(s.n, s.d)}</span>
              <span className="text-sm muted tabular-nums">{int(s.n)} / {int(s.d)} {s.dl}</span>
            </div>
            <p className="mt-2 text-sm">{s.why}</p>
            <p className="mt-1 text-xs text-pink-800">→ {s.act}</p>
          </div>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="card overflow-x-auto">
          <h2 className="h2">Identity resolution, rows per pass</h2>
          <table className="tbl">
            <tbody>
              {p.rows.map(r => (
                <tr key={r.match_method}><td>{METHOD_LABEL[r.match_method] ?? r.match_method}</td><td className="num">{int(r.n)}</td><td className="num muted">{pct(r.n, p.total)}</td></tr>
              ))}
              <tr><td>unresolved</td><td className="num">{int(p.unresolved)}</td><td className="num muted">{pct(p.unresolved, p.total)}</td></tr>
              <tr className="font-semibold"><td>source rows</td><td className="num">{int(p.total)}</td><td></td></tr>
            </tbody>
          </table>
          <p className="mt-2 text-xs muted">online_orders {int(p.perSource.orders)} · pos_tickets {int(p.perSource.tickets)} · loyalty_signups {int(p.perSource.signups)}. <Link className="link" href="/model">How each pass decides</Link>.</p>
        </div>
        <div className="card overflow-x-auto">
          <h2 className="h2">Unresolved rows, by reason</h2>
          <table className="tbl">
            <tbody>{unres.map(u => <tr key={u.source + u.reason}><td>{u.source}</td><td>{u.reason}</td><td className="num">{u.n}</td></tr>)}</tbody>
          </table>
        </div>
      </div>

      <div className="card overflow-x-auto">
        <h2 className="h2">Normalisation: values that arrived but could not be used</h2>
        <p className="mb-3 text-xs muted">The normaliser returns null instead of guessing. Each rejected value is a finding, not a bug.</p>
        <table className="tbl">
          <thead><tr><th>Source</th><th>Field</th><th className="num">Filled in</th><th className="num">Usable</th><th className="num">Rejected</th><th>Typical reason</th></tr></thead>
          <tbody>
            {nulls.map(n => (
              <tr key={n.source + n.field}><td>{n.source}</td><td className="mono">{n.field}</td><td className="num">{n.present}</td><td className="num">{n.usable}</td>
                <td className={`num ${n.rejected ? "font-semibold text-amber-800" : ""}`}>{n.rejected}</td><td className="text-xs">{n.rejected ? n.note : ""}</td></tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="card overflow-x-auto">
        <h2 className="h2">Review queue · {reviews.length} pairs the rule refused to merge</h2>
        <p className="mb-3 text-xs muted">A human decides. Automatic fuzzy merging on names would have joined every pair below, and many are different people (a mother and daughter sharing one email, two Carmen Herreras in Madrid).</p>
        <table className="tbl">
          <thead><tr><th>Reason</th><th>Contact</th><th>Candidate</th><th>Evidence</th></tr></thead>
          <tbody>
            {reviews.map(r => (
              <tr key={r.review_id}>
                <td className="whitespace-nowrap text-xs">{r.reason.replaceAll("_", " ")}</td>
                <td><Link className="link" href={`/contacts/${r.contact_id}`}>#{r.contact_id}</Link> {r.a_name}</td>
                <td><Link className="link" href={`/contacts/${r.candidate_contact_id}`}>#{r.candidate_contact_id}</Link> {r.b_name}</td>
                <td className="text-xs">{r.evidence}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
