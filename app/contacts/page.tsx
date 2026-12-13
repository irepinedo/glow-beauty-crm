import Link from "next/link";
import { sql } from "@/lib/db";
import { eur, fullName, int, date } from "@/lib/format";
import { Consent, Stage } from "../components";

const PAGE = 25;
const STAGES = ["prospect", "new_customer", "repeat", "lapsed"];

export default async function Contacts({ searchParams }: PageProps<"/contacts">) {
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim() : "";
  const stage = typeof sp.stage === "string" && STAGES.includes(sp.stage) ? sp.stage : "";
  const page = Math.max(1, Number(sp.page) || 1);
  const plain = q.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const like = `%${plain}%`;
  const digits = q.replace(/\D/g, "");

  // search by name, by any email the person ever used, any phone, any loyalty card, or the CRM id
  const where = sql`
    where true
    ${stage ? sql`and p.lifecycle_stage = ${stage}` : sql``}
    ${q ? sql`and (
      translate(lower(coalesce(p.first_name,'') || ' ' || coalesce(p.last_name,'')), 'áéíóúàèìòùüñç', 'aeiouaeiouunc') like ${like}
      or p.contact_id::text = ${q}
      or exists (select 1 from contact_identifier i where i.contact_id = p.contact_id
                 and (i.value_norm like ${like} ${digits.length >= 6 ? sql`or i.value_norm like ${"%" + digits + "%"}` : sql``}))
    )` : sql``}`;

  const [{ n }] = await sql`select count(*)::int n from contact_profile p ${where}`;
  const rows = await sql`
    select p.contact_id, p.first_name, p.last_name, p.email_norm, p.phone_norm, p.city, p.lifecycle_stage,
           p.purchases, p.total_spend, p.last_purchase_at, p.consent_email, p.consent_sms, p.reachable_email, p.reachable_sms,
           array_length(p.sources, 1) as n_sources
    from contact_profile p ${where}
    order by p.contact_id limit ${PAGE} offset ${(page - 1) * PAGE}`;
  const pages = Math.max(1, Math.ceil(n / PAGE));
  const qs = (p: number) => `?${new URLSearchParams({ ...(q && { q }), ...(stage && { stage }), page: String(p) })}`;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="h1">Contacts</h1>
          <p className="muted text-sm">{int(n)} people {stage && `· ${stage.replace("_", " ")}`} {q && `· matching “${q}”`}. Merged (dead) ids are never listed.</p>
        </div>
        <form className="flex flex-wrap gap-2" action="/contacts">
          <input name="q" defaultValue={q} placeholder="Name, email, phone, card or id"
            className="w-64 rounded border border-stone-300 bg-white px-3 py-1.5 text-sm" />
          <select name="stage" defaultValue={stage} className="rounded border border-stone-300 bg-white px-2 py-1.5 text-sm">
            <option value="">All stages</option>
            {STAGES.map(s => <option key={s} value={s}>{s.replace("_", " ")}</option>)}
          </select>
          <button className="rounded bg-pink-700 px-3 py-1.5 text-sm font-medium text-white">Search</button>
        </form>
      </div>

      <div className="card overflow-x-auto p-0">
        <table className="tbl">
          <thead>
            <tr><th>ID</th><th>Name</th><th>Email</th><th>Phone</th><th>City</th><th>Stage</th>
              <th className="num">Purchases</th><th className="num">Spend</th><th>Last purchase</th><th>Sources</th><th>Consent</th></tr>
          </thead>
          <tbody>
            {rows.map(r => (
              <tr key={r.contact_id} className="hover:bg-stone-50">
                <td className="mono"><Link className="link" href={`/contacts/${r.contact_id}`}>#{r.contact_id}</Link></td>
                <td><Link href={`/contacts/${r.contact_id}`} className="hover:underline">{fullName(r)}</Link></td>
                <td className="mono text-xs">{r.email_norm ?? <span className="muted">—</span>}</td>
                <td className="mono text-xs">{r.phone_norm ?? <span className="muted">—</span>}</td>
                <td>{r.city ?? "—"}</td>
                <td><Stage stage={r.lifecycle_stage} /></td>
                <td className="num">{r.purchases}</td>
                <td className="num">{eur(r.total_spend)}</td>
                <td className="whitespace-nowrap">{date(r.last_purchase_at)}</td>
                <td className="num">{r.n_sources}</td>
                <td className="space-x-1 whitespace-nowrap">
                  <Consent label="Email" on={r.consent_email} reachable={r.reachable_email} />
                  <Consent label="SMS" on={r.consent_sms} reachable={r.reachable_sms} />
                </td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={11} className="py-8 text-center muted">Nobody matches.</td></tr>}
          </tbody>
        </table>
      </div>

      <div className="flex items-center gap-3 text-sm">
        {page > 1 && <Link className="link" href={qs(page - 1)}>← Previous</Link>}
        <span className="muted">Page {page} of {pages}</span>
        {page < pages && <Link className="link" href={qs(page + 1)}>Next →</Link>}
      </div>
    </div>
  );
}
