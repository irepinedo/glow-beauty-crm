// Checks the identity rule against the ground truth written by the generator.
//   npm run evaluate
// The ground truth is NEVER loaded into the CRM: it is the answer key, used only here.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { sql } from "../lib/db";
import { parseCsv } from "../lib/csv";

async function main() {
  const gt = parseCsv(readFileSync(join(process.cwd(), "data/ground_truth/row_to_person.csv"), "utf8"));
  const people = new Map(parseCsv(readFileSync(join(process.cwd(), "data/ground_truth/people.csv"), "utf8")).map(p => [p.person_id, p]));
  const truth = new Map(gt.map(g => [`${g.source}:${g.line}`, g.person_id]));

  const rows = await sql`
    select s.source_name, s.source_line, l.contact_id, l.match_method
    from (
      select 'online_orders' source_name, raw_id, source_line from source_online_orders union all
      select 'pos_tickets', raw_id, source_line from source_pos_tickets union all
      select 'loyalty_signups', raw_id, source_line from source_loyalty_signups
    ) s left join contact_source_link l on l.source_name = s.source_name and l.source_row_id = s.raw_id`;

  // contact → set of true people, person → set of contacts
  const cToP = new Map<number, Set<string>>(), pToC = new Map<string, Set<number>>();
  let anonResolved = 0, personUnresolved = 0;
  for (const r of rows) {
    const pid = truth.get(`${r.source_name}:${r.source_line}`) ?? "";
    if (r.contact_id == null) { if (pid) personUnresolved++; continue; }
    const cid = Number(r.contact_id);
    if (!pid) { anonResolved++; continue; }
    if (!cToP.has(cid)) cToP.set(cid, new Set()); cToP.get(cid)!.add(pid);
    if (!pToC.has(pid)) pToC.set(pid, new Set()); pToC.get(pid)!.add(cid);
  }
  const overMerged = [...cToP].filter(([, ps]) => ps.size > 1);
  const split = [...pToC].filter(([, cs]) => cs.size > 1);

  console.log(`True people with at least one resolved row: ${pToC.size}`);
  console.log(`Live contacts holding them:                 ${cToP.size}`);
  console.log(`Contacts that wrongly join 2+ people:        ${overMerged.length}  ← false merges (must be 0)`);
  console.log(`People split over 2+ contacts:               ${split.length}  ← missed merges`);
  console.log(`Anonymous rows wrongly given a person:       ${anonResolved}`);
  console.log(`Rows of a real person left unresolved:       ${personUnresolved}`);
  const why: Record<string, number> = {};
  for (const [pid] of split) {
    const tags = people.get(pid)?.tags || "(no tag)";
    why[tags] = (why[tags] ?? 0) + 1;
  }
  console.log("\nMissed merges, by the defect that caused them:", why);
  const reviews = await sql`select contact_id, candidate_contact_id from review_queue`;
  const inReview = split.filter(([, cs]) => reviews.some(r => cs.has(Number(r.contact_id)) && cs.has(Number(r.candidate_contact_id))));
  console.log(`Missed merges already waiting in the review queue: ${inReview.length} of ${split.length}`);
  const pairsInReview = reviews.length;
  const truePairs = reviews.filter(r => [...pToC.values()].some(cs => cs.has(Number(r.contact_id)) && cs.has(Number(r.candidate_contact_id)))).length;
  console.log(`Review queue: ${pairsInReview} pairs, ${truePairs} really the same person, ${pairsInReview - truePairs} really different people`);
  if (overMerged.length) console.log("False merges:", overMerged.slice(0, 10).map(([c, ps]) => `${c}: ${[...ps].join(",")}`));
  await sql.end();
}
main().catch(e => { console.error(e); process.exit(1); });
