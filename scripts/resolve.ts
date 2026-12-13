// Runs identity resolution over the raw source tables and writes the golden record.
//   npm run resolve            → resolves only rows that are not linked yet (idempotent)
//   npm run resolve -- --reset → wipes contacts/links and resolves everything from scratch
//
// Interactions and consent events are DERIVED from links + raw rows, so they are
// rebuilt on every run: if a merge moved a row to another person, its purchases move too.
import type postgres from "postgres";
import { sql } from "../lib/db";
import { loadSourceRows } from "../lib/source-rows";
import { resolve, type Contact, type Identifier, type Link, type SourceName } from "../lib/resolution";
import { normAmount, normConsent, normDate } from "../lib/normalise";

async function main() {
  const reset = process.argv.includes("--reset");
  if (reset) {
    await sql`truncate review_queue, contact_merge, consent_event, interaction, contact_source_link, contact_identifier, contact restart identity cascade`;
    console.log("reset: golden record wiped, raw sources untouched");
  }

  const rows = await loadSourceRows(sql);

  // current state of the golden record
  const contacts = new Map<number, Contact>();
  for (const c of await sql`select * from contact`) {
    contacts.set(Number(c.contact_id), {
      id: Number(c.contact_id), email: c.email_norm, phone: c.phone_norm, firstName: c.first_name, lastName: c.last_name,
      nameNorm: c.name_norm, city: c.city, cityNorm: c.city ? c.city.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase() : null,
      skin: c.skin_type, createdBy: c.created_by, mergedInto: c.merged_into ? Number(c.merged_into) : null, nameFromOrders: false,
    });
  }
  const identifiers: Identifier[] = (await sql`select * from contact_identifier`).map(i => ({
    contactId: Number(i.contact_id), kind: i.kind, value: i.value_norm, source: i.source_name }));
  const links: Link[] = (await sql`select * from contact_source_link`).map(l => ({
    contactId: Number(l.contact_id), source: l.source_name as SourceName, rawId: Number(l.source_row_id), method: l.match_method,
    pass: l.match_pass, score: Number(l.match_score), flagged: l.flagged,
    originalContactId: l.original_contact_id ? Number(l.original_contact_id) : null }));

  const plan = resolve(rows, { contacts, identifiers, links });

  await sql.begin(async tx => {
    const newContacts = [...contacts.values()].filter(c => c.isNew);
    const dbContact = (c: Contact) => ({
      contact_id: c.id, email_norm: c.email, phone_norm: c.phone, first_name: c.firstName, last_name: c.lastName,
      name_norm: c.nameNorm, city: c.city, skin_type: c.skin, created_by: c.createdBy, merged_into: null,
    });
    // insert all new contacts first without merged_into (a loser may point at a contact created in the same run)
    for (let i = 0; i < newContacts.length; i += 500)
      await tx`insert into contact ${tx(newContacts.slice(i, i + 500).map(dbContact))}`;
    for (const c of [...contacts.values()].filter(c => c.dirty || (c.isNew && c.mergedInto))) {
      await tx`update contact set email_norm = ${c.email}, phone_norm = ${c.phone}, first_name = ${c.firstName},
        last_name = ${c.lastName}, name_norm = ${c.nameNorm}, city = ${c.city}, skin_type = ${c.skin},
        merged_into = ${c.mergedInto}, merged_at = ${c.mergedInto ? tx`now()` : null}
        where contact_id = ${c.id}`;
    }
    await tx`select setval(pg_get_serial_sequence('contact','contact_id'), greatest((select max(contact_id) from contact), 1))`;

    if (plan.newIdentifiers.length)
      for (let i = 0; i < plan.newIdentifiers.length; i += 500)
        await tx`insert into contact_identifier ${tx(plan.newIdentifiers.slice(i, i + 500).map(x => ({
          contact_id: x.contactId, kind: x.kind, value_norm: x.value, source_name: x.source })))} on conflict do nothing`;

    const linkRow = (l: Link) => ({ contact_id: l.contactId, source_name: l.source, source_row_id: l.rawId, match_method: l.method,
      match_pass: l.pass, match_score: l.score, flagged: l.flagged, original_contact_id: l.originalContactId });
    const newLinks = links.filter(l => l.isNew);
    for (let i = 0; i < newLinks.length; i += 500)
      await tx`insert into contact_source_link ${tx(newLinks.slice(i, i + 500).map(linkRow))}`;
    for (const l of links.filter(l => l.dirty && !l.isNew))
      await tx`update contact_source_link set contact_id = ${l.contactId}, match_method = ${l.method}, match_pass = ${l.pass},
        match_score = ${l.score}, flagged = ${l.flagged}, original_contact_id = ${l.originalContactId}
        where source_name = ${l.source} and source_row_id = ${l.rawId}`;

    if (plan.merges.length)
      await tx`insert into contact_merge ${tx(plan.merges.map(m => ({ loser_id: m.loser, survivor_id: m.survivor, rule: m.rule, evidence: m.evidence })))}`;
    // reviews point at live ids
    const live = (id: number): number => { let c = contacts.get(id)!; while (c.mergedInto) c = contacts.get(c.mergedInto)!; return c.id; };
    const reviews = plan.reviews.map(r => ({ contact_id: live(r.contactId), candidate_contact_id: live(r.candidateId), reason: r.reason, evidence: r.evidence }))
      .filter(r => r.contact_id !== r.candidate_contact_id);
    if (reviews.length) await tx`insert into review_queue ${tx(reviews)}`;

    await rebuildDerived(tx);
  });

  // report: this run, and the cumulative state of the link table
  console.log("\nThis run:", plan.counts, `\nmerges: ${plan.merges.length}, reviews: ${plan.reviews.length}`);
  const byPass = await sql`select match_pass, match_method, count(*)::int n from contact_source_link group by 1,2 order by 1,2`;
  const [{ total }] = await sql`select ((select count(*) from source_online_orders)+(select count(*) from source_pos_tickets)+(select count(*) from source_loyalty_signups))::int total`;
  const [{ live_contacts, dead }] = await sql`select count(*) filter (where merged_into is null)::int live_contacts, count(*) filter (where merged_into is not null)::int dead from contact`;
  console.log(`\nOf ${total} source rows:`);
  for (const r of byPass) console.log(`  pass ${r.match_pass} ${r.match_method.padEnd(20)} ${r.n}`);
  const linkedN = byPass.reduce((a, r) => a + r.n, 0);
  console.log(`  unresolved              ${total - linkedN}`);
  console.log(`→ ${live_contacts} live contacts, ${dead} merged (dead) ids kept`);
  await sql.end();
}

// Interactions and consent are rebuilt from links + raw rows every run.
async function rebuildDerived(tx: postgres.TransactionSql) {
  await tx`delete from interaction`;
  await tx`delete from consent_event`;
  const links = await tx`select l.contact_id, l.source_name, l.source_row_id, l.match_method from contact_source_link l where l.match_method <> 'exact_duplicate'`;
  const bySrc = (s: string) => new Map(links.filter(l => l.source_name === s).map(l => [Number(l.source_row_id), Number(l.contact_id)]));
  const inter: Record<string, unknown>[] = [], consent: Record<string, unknown>[] = [];

  const lo = bySrc("online_orders");
  for (const r of await tx`select * from source_online_orders`) {
    const cid = lo.get(Number(r.raw_id)); if (!cid) continue;
    const at = normDate(r.ordered_at); if (!at) continue;
    inter.push({ contact_id: cid, occurred_at: at, type: "online_order", sku: r.sku, amount_eur: normAmount(r.amount_eur), channel: "online", source_name: "online_orders", source_record_id: r.order_id });
    const g = normConsent(r.email_marketing);
    if (g !== null) consent.push({ contact_id: cid, channel: "email", granted: g, stated_at: at, source_name: "online_orders", source_row_id: r.raw_id });
  }
  const lp = bySrc("pos_tickets");
  for (const r of await tx`select * from source_pos_tickets`) {
    const cid = lp.get(Number(r.raw_id)); if (!cid) continue;
    const at = normDate(r.sold_at); if (!at) continue;
    inter.push({ contact_id: cid, occurred_at: at, type: "store_purchase", sku: r.sku, amount_eur: normAmount(r.amount_eur), channel: "store", source_name: "pos_tickets", source_record_id: r.ticket_id });
  }
  const ll = bySrc("loyalty_signups");
  for (const r of await tx`select * from source_loyalty_signups`) {
    const cid = ll.get(Number(r.raw_id)); if (!cid) continue;
    const at = normDate(r.signed_up_on); if (!at) continue;  // undated form: no interaction, and its consent cannot be proven
    inter.push({ contact_id: cid, occurred_at: at, type: "loyalty_signup", sku: null, amount_eur: null, channel: "store", source_name: "loyalty_signups", source_record_id: r.card_number });
    const ge = normConsent(r.consent_email), gs = normConsent(r.consent_sms);
    if (ge !== null) consent.push({ contact_id: cid, channel: "email", granted: ge, stated_at: at, source_name: "loyalty_signups", source_row_id: r.raw_id });
    if (gs !== null) consent.push({ contact_id: cid, channel: "sms", granted: gs, stated_at: at, source_name: "loyalty_signups", source_row_id: r.raw_id });
  }
  for (let i = 0; i < inter.length; i += 500) await tx`insert into interaction ${tx(inter.slice(i, i + 500))}`;
  for (let i = 0; i < consent.length; i += 500) await tx`insert into consent_event ${tx(consent.slice(i, i + 500))}`;
}

main().catch(e => { console.error(e); process.exit(1); });
