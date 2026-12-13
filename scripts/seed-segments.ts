// Saves the activation plan's segments as RULES (criteria JSON), not as lists.
//   npm run seed:segments   (safe to re-run: replaces segments with the same name)
import { sql } from "../lib/db";

export const SEEDED = [
  {
    name: "Replenishment due (email)",
    description: "Bought a product with a known replacement cycle; it runs out between 7 days from now and 21 days ago. Activation: replenishment reminder.",
    criteria: { channel: "email", replenishment_due: true },
  },
  {
    name: "Reactivation: 9-18 months silent (email)",
    description: "Customers with email consent whose last purchase was 270-540 days ago. Activation: reactivation with a defined stop.",
    criteria: { channel: "email", lifecycle: ["lapsed"], min_days_since_purchase: 270, max_days_since_purchase: 540 },
  },
  {
    name: "Second-purchase onboarding (journey audience)",
    description: "Exactly one purchase, 30-60 days ago. Entry audience of the onboarding journey trigger.",
    criteria: { channel: "email", min_purchases: 1, max_purchases: 1, min_days_since_purchase: 30, max_days_since_purchase: 60 },
  },
  {
    name: "Prospects with consent who never bought",
    description: "Signed a loyalty card (often at a masterclass) and never bought. The only audience where a discount is justified.",
    criteria: { channel: "email", lifecycle: ["prospect"] },
  },
  {
    name: "Top decile by value: early access",
    description: "Top 10% of customers by spend. No discount: early access to launches.",
    criteria: { channel: "email", min_value_decile: 10 },
  },
  {
    name: "Re-permission: email consent older than 2 years",
    description: "Consent collected more than 730 days ago and never restated. Ask again before the law decides for us.",
    criteria: { channel: "email", consent_older_than_days: 730 },
  },
];

async function main() {
  for (const s of SEEDED) {
    await sql`delete from segment where name = ${s.name}`;
    await sql`insert into segment (name, description, criteria) values (${s.name}, ${s.description}, ${sql.json(s.criteria)})`;
    const [{ n }] = await sql`select count(*)::int n from segment_members(${sql.json(s.criteria)})`;
    console.log(`${String(n).padStart(4)}  ${s.name}`);
  }
  await sql.end();
}
main().catch(e => { console.error(e); process.exit(1); });
