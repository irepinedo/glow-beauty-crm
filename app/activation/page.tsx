import Link from "next/link";
import { sql } from "@/lib/db";
import { describe, sanitize, type Criteria } from "@/lib/criteria";
import { int, pct } from "@/lib/format";

// The journey's control group is chosen by a hash of the contact id: stable (the same person is always
// in the same arm), random with respect to behaviour, and reproducible by anyone with the SQL.
const CONTROL_PCT = 20;
const JOURNEY_SALT = "onboarding-v1";

async function segmentByName(name: string) {
  const [s] = await sql`select segment_id, name, criteria from segment where name = ${name}`;
  if (!s) return null;
  const c = sanitize(s.criteria);
  const [{ n }] = await sql`select count(*)::int n from segment_members(${sql.json(c)})`;
  return { id: s.segment_id as number, name: s.name as string, c, n: n as number };
}

export default async function Activation() {
  const [repl, react, onb] = await Promise.all([
    segmentByName("Replenishment due (email)"),
    segmentByName("Reactivation: 9-18 months silent (email)"),
    segmentByName("Second-purchase onboarding (journey audience)"),
  ]);
  const onbC: Criteria = onb?.c ?? { channel: "email", min_purchases: 1, max_purchases: 1, min_days_since_purchase: 30, max_days_since_purchase: 60 };
  const [split] = await sql`
    select count(*) filter (where abs(hashtext(contact_id::text || ${JOURNEY_SALT})) % 100 <  ${CONTROL_PCT})::int as control,
           count(*) filter (where abs(hashtext(contact_id::text || ${JOURNEY_SALT})) % 100 >= ${CONTROL_PCT})::int as treatment
    from segment_members(${sql.json(onbC)})`;
  // how many people this journey would see in a year: first purchases in the last 12 months that never had a second
  const [flow] = await sql`
    select count(*) filter (where first_purchase_at >= crm_as_of() - 365)::int as first_buyers_12m,
           count(*) filter (where first_purchase_at >= crm_as_of() - 365 and purchases = 1)::int as still_one,
           count(*) filter (where first_purchase_at >= crm_as_of() - 365 and reachable_email)::int as first_buyers_12m_reachable
    from contact_profile`;
  const [base] = await sql`
    with firsts as (
      select contact_id, min(occurred_at) f from interaction where type <> 'loyalty_signup' group by 1
    ), second as (
      select f.contact_id, bool_or(i.occurred_at > f.f and i.occurred_at <= f.f + interval '90 days') as rebought
      from firsts f join interaction i on i.contact_id = f.contact_id and i.type <> 'loyalty_signup'
      where f.f < crm_as_of() - 90
      group by 1
    ) select count(*)::int as n, count(*) filter (where rebought)::int as rebought from second`;

  return (
    <div className="space-y-8">
      <div>
        <h1 className="h1">Activation plan</h1>
        <p className="muted max-w-3xl text-sm">Two audiences built as working segments, and one journey specified as a trigger. Nothing is sent from here: the CRM’s job is to produce the right audience and say how we would know it worked.</p>
      </div>

      <Seg n={1} s={repl} title="Replenishment reminder" data="Bought a product with a known replacement cycle (serum 45 days, cleanser 60, sunscreen 90…), and it runs out between 21 days ago and 7 days from now."
        action="Email with the exact product they bought, timed to when it runs out, not to our calendar. No discount: they need it anyway. This is the easiest revenue in cosmetics."
        measure="Repurchase of the same category within 21 days, compared with the same window for people due in the previous month." />

      <Seg n={2} s={react} title="Reactivation of the 9-18 month silent" data="Email consent, at least one past purchase, last purchase between 270 and 540 days ago (lifecycle = lapsed)."
        action="Two messages, 10 days apart: “what’s new in your favourite category”, then one offer. Defined stop: whoever ignores both is suppressed from marketing for 6 months. Beyond 18 months they go to the stale base, not here."
        measure="Purchase within 30 days of the first message vs. a 20% hold-out of the same segment." />

      <div className="card space-y-3">
        <div className="text-xs font-semibold uppercase tracking-wide text-pink-700">Journey trigger</div>
        <h2 className="text-lg font-semibold">Second-purchase onboarding</h2>
        <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[180px_1fr]">
          <dt className="font-medium">Event that starts it</dt>
          <dd>A contact’s <b>first purchase</b> (online order or till ticket) is recorded. The clock starts on that date.</dd>
          <dt className="font-medium">Who enters</dt>
          <dd>On day 30 after the first purchase, if there is still no second purchase and the contact has email consent and a usable email. {onb && <>Today that is <Link className="link" href={`/segments/${onb.id}`}><b>{int(onb.n)}</b> people</Link> (rule: {describe(onbC)}).</>}</dd>
          <dt className="font-medium">Who is excluded</dt>
          <dd>Anyone who buys again before day 30 (they leave immediately) · no consent or no usable email (enforced by the query) · merged/dead ids · contacts in the review queue until a human resolves them · anyone who received another campaign in the last 7 days.</dd>
          <dt className="font-medium">What they get</dt>
          <dd>Day 30: how to use what they bought + the product that pairs with it (from their category). Day 45: if still no purchase, 10% off the second order, valid 14 days. Exit on purchase or on day 60.</dd>
          <dt className="font-medium">Control group</dt>
          <dd>{CONTROL_PCT}% of entrants, chosen by <code>hash(contact_id + “{JOURNEY_SALT}”) mod 100 &lt; {CONTROL_PCT}</code>: stable, reproducible, unrelated to behaviour. They receive nothing from this journey. Today: <b>{split.treatment}</b> treatment, <b>{split.control}</b> control.</dd>
          <dt className="font-medium">How we know it worked</dt>
          <dd>Second-purchase rate within 90 days of the first purchase, treatment vs control. Baseline from history: {int(base.rebought)} of {int(base.n)} first-time buyers bought again within 90 days ({pct(base.rebought, base.n)}). The journey has to beat that in the treatment arm, net of the discount cost.</dd>
          <dt className="font-medium">Volume</dt>
          <dd>{int(flow.first_buyers_12m)} first purchases in the last 12 months, {int(flow.first_buyers_12m_reachable)} of them reachable by email. A small shop: read the result after two quarters, not two weeks.</dd>
        </dl>
      </div>
    </div>
  );
}

function Seg({ n, s, title, data, action, measure }: { n: number; s: Awaited<ReturnType<typeof segmentByName>>; title: string; data: string; action: string; measure: string }) {
  return (
    <div className="card grid gap-4 md:grid-cols-[1fr_200px]">
      <div className="space-y-2 text-sm">
        <div className="text-xs font-semibold uppercase tracking-wide text-pink-700">Segment {n}</div>
        <h2 className="text-lg font-semibold">{title}</h2>
        <p><b>What the data says:</b> {data}</p>
        <p><b>What we do:</b> {action}</p>
        <p><b>How we would know:</b> {measure}</p>
        {s && <p className="text-xs muted">Stored rule: {describe(s.c)}</p>}
      </div>
      <div className="text-center md:border-l md:border-stone-200 md:pl-4">
        {s ? <>
          <div className="text-4xl font-semibold tabular-nums">{s.n}</div>
          <div className="text-xs muted">people right now</div>
          <Link href={`/segments/${s.id}`} className="mt-3 inline-block text-sm link">Open segment</Link>
          <a href={`/api/segments/${s.id}/export`} className="mt-1 block text-sm link">Download CSV</a>
        </> : <p className="text-sm muted">Run <code>npm run seed:segments</code></p>}
      </div>
    </div>
  );
}
