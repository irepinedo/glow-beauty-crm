import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { sql } from "@/lib/db";
import { date, eur, fullName, METHOD_LABEL } from "@/lib/format";
import { Consent, Stage } from "../../components";

export default async function ContactDetail({ params, searchParams }: PageProps<"/contacts/[id]">) {
  const { id: raw } = await params;
  const sp = await searchParams;
  if (!/^\d+$/.test(raw)) notFound();
  const id = Number(raw);

  // a dead identifier still resolves: follow merged_into to the survivor
  const [c0] = await sql`select contact_id, merged_into from contact where contact_id = ${id}`;
  if (!c0) notFound();
  if (c0.merged_into) {
    const [s] = await sql`
      with recursive chain as (
        select contact_id, merged_into from contact where contact_id = ${id}
        union all select c.contact_id, c.merged_into from contact c join chain on c.contact_id = chain.merged_into
      ) select contact_id from chain where merged_into is null`;
    redirect(`/contacts/${s.contact_id}?from=${id}`);
  }

  const [p] = await sql`select * from contact_profile where contact_id = ${id}`;
  const [c] = await sql`select created_by, created_at from contact where contact_id = ${id}`;
  const [ids, timeline, links, consents, merged, reviews] = await Promise.all([
    sql`select kind, value_norm, source_name from contact_identifier where contact_id = ${id} order by kind, value_norm`,
    sql`select i.occurred_at, i.type, i.channel, i.amount_eur, i.source_name, i.source_record_id, pc.product, pc.category
        from interaction i left join product_catalog pc on pc.sku = i.sku
        where i.contact_id = ${id} order by i.occurred_at desc`,
    sql`
      select l.source_name, l.source_row_id, l.match_method, l.match_score, l.flagged, l.original_contact_id,
             coalesce(o.order_id, t.ticket_id, s.card_number) as record_id,
             coalesce(o.customer_email, s.email) as raw_email,
             coalesce(o.phone, t.customer_phone, s.mobile) as raw_phone,
             coalesce(nullif(trim(concat_ws(' ', o.first_name, o.last_name)), ''), s.full_name) as raw_name,
             coalesce(t.loyalty_card, s.card_number) as raw_card,
             coalesce(o.ordered_at, t.sold_at, s.signed_up_on) as raw_date
      from contact_source_link l
      left join source_online_orders   o on l.source_name = 'online_orders'   and o.raw_id = l.source_row_id
      left join source_pos_tickets     t on l.source_name = 'pos_tickets'     and t.raw_id = l.source_row_id
      left join source_loyalty_signups s on l.source_name = 'loyalty_signups' and s.raw_id = l.source_row_id
      where l.contact_id = ${id}
      order by l.match_pass, l.source_name, l.source_row_id`,
    sql`select channel, granted, stated_at, source_name from consent_event where contact_id = ${id} order by stated_at desc`,
    sql`select loser_id, rule, evidence, merged_at from contact_merge where survivor_id = ${id}`,
    sql`select r.*, case when r.contact_id = ${id} then r.candidate_contact_id else r.contact_id end as other
        from review_queue r where r.contact_id = ${id} or r.candidate_contact_id = ${id}`,
  ]);
  const purchases = timeline.filter(t => t.type !== "loyalty_signup");
  const sources = [...new Set(links.map(l => l.source_name))];

  return (
    <div className="space-y-6">
      {sp.from && (
        <div className="rounded border border-amber-300 bg-amber-50 px-4 py-2 text-sm text-amber-900">
          Contact #{String(sp.from)} was merged into this one. The old id still works and lands here.
        </div>
      )}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link href="/contacts" className="text-sm muted hover:underline">← Contacts</Link>
          <h1 className="h1 mt-1">{fullName(p)} <span className="mono text-base muted">#{id}</span></h1>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
            <Stage stage={p.lifecycle_stage} />
            <Consent label="Email" on={p.consent_email} reachable={p.reachable_email} />
            <Consent label="SMS" on={p.consent_sms} reachable={p.reachable_sms} />
            <span className="muted">· {sources.length} source{sources.length === 1 ? "" : "s"}: {sources.join(", ")}</span>
          </div>
        </div>
        <div className="text-right text-xs muted">created by pass “{c.created_by}”<br />id minted by this CRM, never by a source</div>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <div className="card">
          <h2 className="h2">Who</h2>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
            <dt className="muted">Email</dt><dd className="mono">{p.email_norm ?? "—"}</dd>
            <dt className="muted">Phone</dt><dd className="mono">{p.phone_norm ?? "—"}</dd>
            <dt className="muted">City</dt><dd>{p.city ?? "—"}</dd>
            <dt className="muted">Skin type</dt><dd>{p.skin_type ?? "—"}</dd>
          </dl>
          <h3 className="mt-4 mb-1 text-sm font-semibold">Every key this person has used</h3>
          <ul className="space-y-0.5 text-sm">
            {ids.map(i => <li key={i.kind + i.value_norm}><span className="muted">{i.kind}</span> <span className="mono">{i.value_norm}</span></li>)}
          </ul>
        </div>
        <div className="card">
          <h2 className="h2">Derived (computed, never typed)</h2>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
            <dt className="muted">Purchases</dt><dd>{p.purchases} ({p.online_purchases} online · {p.store_purchases} store)</dd>
            <dt className="muted">Total spend</dt><dd>{eur(p.total_spend)}</dd>
            <dt className="muted">Average ticket</dt><dd>{eur(p.avg_ticket)}</dd>
            <dt className="muted">Value decile</dt><dd>{p.value_decile ?? "—"}{p.value_decile === 10 && " (top 10%)"}</dd>
            <dt className="muted">First / last</dt><dd>{date(p.first_purchase_at)} → {date(p.last_purchase_at)}</dd>
            <dt className="muted">Days since buying</dt><dd>{p.days_since_last_purchase ?? "—"}</dd>
            <dt className="muted">Channel</dt><dd>{p.channel_preference ?? "—"}</dd>
            <dt className="muted">Favourite category</dt><dd>{p.favourite_category ?? "—"}</dd>
            <dt className="muted">Replenish due</dt><dd>{p.replenish_due ? `${date(p.replenish_due)} (${p.last_repl_category})` : "—"}</dd>
          </dl>
        </div>
        <div className="card overflow-x-auto">
          <h2 className="h2">Consent history</h2>
          <p className="mb-2 text-xs muted">The latest statement per channel wins. An undated form proves nothing and is not stored.</p>
          <table className="tbl">
            <tbody>
              {consents.map((e, i) => (
                <tr key={i}><td>{e.channel}</td><td>{e.granted ? "granted" : "refused"}</td><td className="whitespace-nowrap">{date(e.stated_at)}<div className="muted text-xs">{e.source_name}</div></td></tr>
              ))}
              {consents.length === 0 && <tr><td className="muted">No consent statement on record → in no audience.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>

      <div className="card overflow-x-auto">
        <h2 className="h2">Sources resolved into this contact</h2>
        <p className="mb-3 text-xs muted">The raw values exactly as they arrived, and the pass of the identity rule that attached each row. This is the answer to “why do you think these are the same person?”.</p>
        <table className="tbl">
          <thead><tr><th>Source</th><th>Record</th><th>Name as typed</th><th>Email as typed</th><th>Phone as typed</th><th>Card</th><th>Date as typed</th><th>Rule</th><th className="num">Score</th></tr></thead>
          <tbody>
            {links.map(l => (
              <tr key={l.source_name + l.source_row_id} className={l.flagged ? "bg-amber-50" : ""}>
                <td className="whitespace-nowrap">{l.source_name}</td>
                <td className="mono text-xs">{l.record_id}</td>
                <td>{l.raw_name || "—"}</td>
                <td className="mono text-xs">{l.raw_email ? JSON.stringify(l.raw_email) : "—"}</td>
                <td className="mono text-xs">{l.raw_phone || "—"}</td>
                <td className="mono text-xs">{l.raw_card || "—"}</td>
                <td className="mono text-xs whitespace-nowrap">{l.raw_date}</td>
                <td>{METHOD_LABEL[l.match_method] ?? l.match_method}
                  {l.original_contact_id && <span className="muted"> (was <Link className="link" href={`/contacts/${l.original_contact_id}`}>#{l.original_contact_id}</Link>)</span>}</td>
                <td className="num">{Number(l.match_score).toFixed(2)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {(merged.length > 0 || reviews.length > 0) && (
          <div className="mt-4 space-y-1 text-sm">
            {merged.map(m => (
              <p key={m.loser_id}>Merged identity: <Link className="link" href={`/contacts/${m.loser_id}`}>#{m.loser_id}</Link> → #{id} by <code>{m.rule}</code> ({m.evidence}). The old id is kept and redirects here.</p>
            ))}
            {reviews.map(r => (
              <p key={r.review_id} className="text-amber-800">In review queue with <Link className="link" href={`/contacts/${r.other}`}>#{r.other}</Link>: <code>{r.reason}</code> — {r.evidence}. Not merged.</p>
            ))}
          </div>
        )}
      </div>

      <div className="card overflow-x-auto">
        <h2 className="h2">Timeline · all sources, newest first</h2>
        <table className="tbl">
          <thead><tr><th>Date</th><th>What</th><th>Channel</th><th>Product</th><th className="num">Amount</th><th>Source record</th></tr></thead>
          <tbody>
            {timeline.map(t => (
              <tr key={t.source_name + t.source_record_id}>
                <td className="whitespace-nowrap">{date(t.occurred_at)}</td>
                <td>{t.type.replace("_", " ")}</td>
                <td>{t.channel}</td>
                <td>{t.product ? <>{t.product} <span className="muted text-xs">· {t.category}</span></> : "—"}</td>
                <td className="num">{t.amount_eur != null ? eur(t.amount_eur) : ""}</td>
                <td className="mono text-xs">{t.source_record_id}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-2 text-xs muted">{purchases.length} purchases, {eur(purchases.reduce((a, t) => a + Number(t.amount_eur ?? 0), 0))} in total.</p>
      </div>
    </div>
  );
}
