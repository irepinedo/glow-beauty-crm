// Every number shown in the app comes from one of these queries.
// The same SQL is in supabase/quality.sql so it can be run by hand in the SQL Editor.
import { sql } from "./db";
import { loadSourceRows } from "./source-rows";

export async function passCounts() {
  const rows = await sql`
    select match_pass, match_method, count(*)::int as n, bool_or(flagged) as flagged
    from contact_source_link group by 1, 2 order by 1, 2`;
  const [t] = await sql`
    select (select count(*) from source_online_orders)::int   as orders,
           (select count(*) from source_pos_tickets)::int     as tickets,
           (select count(*) from source_loyalty_signups)::int as signups`;
  const total = t.orders + t.tickets + t.signups;
  const linked = rows.reduce((a, r) => a + r.n, 0);
  return { rows, total, linked, unresolved: total - linked, perSource: t };
}

export async function headline() {
  const [c] = await sql`
    select count(*) filter (where merged_into is null)::int     as live,
           count(*) filter (where merged_into is not null)::int as dead
    from contact`;
  const [r] = await sql`select count(*)::int as open from review_queue where status = 'open'`;
  return { live: c.live, dead: c.dead, reviewsOpen: r.open };
}

type Q = { total: number; usable_email: number; any_consent: number; consent_email: number; consent_sms: number;
  stale_24m: number; unreachable: number; reachable_email: number; reachable_sms: number };

/** The six numbers of the data quality panel, each with its denominator. */
export async function qualitySix() {
  const [q] = await sql<Q[]>`
    select count(*)::int                                                  as total,
           count(*) filter (where email_norm is not null)::int            as usable_email,
           count(*) filter (where consent_email or consent_sms)::int      as any_consent,
           count(*) filter (where consent_email)::int                     as consent_email,
           count(*) filter (where consent_sms)::int                       as consent_sms,
           count(*) filter (where last_interaction_at is null
                              or days_since_last_interaction > 730)::int  as stale_24m,
           count(*) filter (where not reachable_email and not reachable_sms)::int as unreachable,
           count(*) filter (where reachable_email)::int                   as reachable_email,
           count(*) filter (where reachable_sms)::int                     as reachable_sms
    from contact_profile`;
  const [m] = await sql<{ merged_ids: number; rows_joined: number }[]>`
    select (select count(*) from contact where merged_into is not null)::int as merged_ids,
           (select count(*) from contact_source_link where match_method in ('email','phone','loyalty_card','phone_merge','exact_duplicate'))::int as rows_joined`;
  const p = await passCounts();
  return { ...q, ...m, sourceRows: p.total, unresolved: p.unresolved };
}

/** How many raw values could not be normalised, per field. These nulls are findings. */
export async function normalisationNulls() {
  const rows = await loadSourceRows(sql);
  const raw = {
    orders: await sql`select customer_email, phone, ordered_at, amount_eur from source_online_orders`,
    tickets: await sql`select loyalty_card, customer_phone, sold_at, amount_eur from source_pos_tickets`,
    signups: await sql`select full_name, email, mobile, signed_up_on from source_loyalty_signups`,
  };
  const filled = (v: unknown) => typeof v === "string" && v.trim() !== "";
  const by = (s: string) => rows.filter(r => r.source === s);
  const o = by("online_orders"), t = by("pos_tickets"), l = by("loyalty_signups");
  const line = (source: string, field: string, present: number, usable: number, note: string) =>
    ({ source, field, present, usable, rejected: present - usable, note });
  return [
    line("online_orders", "customer_email", raw.orders.filter(r => filled(r.customer_email)).length, o.filter(r => r.email).length, "no TLD, double @, or a word instead of an email"),
    line("online_orders", "phone", raw.orders.filter(r => filled(r.phone)).length, o.filter(r => r.phone).length, "not a Spanish number in any accepted format"),
    line("online_orders", "ordered_at", raw.orders.filter(r => filled(r.ordered_at)).length, o.filter(r => r.occurredAt).length, "date does not exist"),
    line("pos_tickets", "loyalty_card", raw.tickets.filter(r => filled(r.loyalty_card)).length, t.filter(r => r.card).length, "wrong shape: a digit missing"),
    line("pos_tickets", "customer_phone", raw.tickets.filter(r => filled(r.customer_phone)).length, t.filter(r => r.phone).length, "not a Spanish number"),
    line("pos_tickets", "sold_at", raw.tickets.filter(r => filled(r.sold_at)).length, t.filter(r => r.occurredAt).length, "31/02, 31/04…: the date does not exist"),
    line("loyalty_signups", "full_name", raw.signups.filter(r => filled(r.full_name)).length, l.filter(r => r.nameNorm).length, "a phone number typed into the name field"),
    line("loyalty_signups", "email", raw.signups.filter(r => filled(r.email)).length, l.filter(r => r.email).length, "malformed"),
    line("loyalty_signups", "mobile", raw.signups.filter(r => filled(r.mobile)).length, l.filter(r => r.phone).length, "not a Spanish number"),
    line("loyalty_signups", "signed_up_on", raw.signups.filter(r => filled(r.signed_up_on)).length, l.filter(r => r.occurredAt).length, "date does not exist → consent on that form cannot be proven"),
  ];
}

/** "Customer records" as each system sees them: one per email online, one per card, one per phone at the till. */
export async function recordsAsSystemsSeeThem() {
  const rows = await loadSourceRows(sql);
  const orders = new Set(rows.filter(r => r.source === "online_orders").map(r => r.email ?? r.phone).filter(Boolean)).size;
  const cards = new Set(rows.filter(r => r.source === "loyalty_signups").map(r => r.card).filter(Boolean)).size;
  const tillPhones = new Set(rows.filter(r => r.source === "pos_tickets" && !r.card).map(r => r.phone).filter(Boolean)).size;
  return { orders, cards, tillPhones, total: orders + cards + tillPhones };
}

export async function unresolvedByReason() {
  return sql`
    with u as (
      select 'pos_tickets' as source,
             case when nullif(trim(loyalty_card), '') is not null then 'loyalty card not issued / mistyped'
                  when nullif(trim(customer_phone), '') is null then 'anonymous ticket: no card, no phone'
                  else 'other' end as reason
      from source_pos_tickets t
      where not exists (select 1 from contact_source_link l where l.source_name = 'pos_tickets' and l.source_row_id = t.raw_id)
      union all
      select 'online_orders', 'no usable email and no phone'
      from source_online_orders o
      where not exists (select 1 from contact_source_link l where l.source_name = 'online_orders' and l.source_row_id = o.raw_id)
      union all
      select 'loyalty_signups', 'unresolved form'
      from source_loyalty_signups s
      where not exists (select 1 from contact_source_link l where l.source_name = 'loyalty_signups' and l.source_row_id = s.raw_id)
    )
    select source, reason, count(*)::int as n from u group by 1, 2 order by n desc`;
}

export async function anonymousRevenue() {
  const [r] = await sql`
    select coalesce(sum(amount_eur), 0)::numeric(10,2) as identified from interaction where type <> 'loyalty_signup'`;
  const unresolved = await sql`
    select distinct on (ticket_id) amount_eur from source_pos_tickets t
    where not exists (select 1 from contact_source_link l where l.source_name = 'pos_tickets' and l.source_row_id = t.raw_id)`;
  const anon = unresolved.reduce((a, x) => a + (Number(String(x.amount_eur).replace(",", ".")) || 0), 0);
  return { identified: Number(r.identified), anonymous: Math.round(anon * 100) / 100 };
}
