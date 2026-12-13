# Glow Beauty CRM

**Live:** `https://YOUR-PROJECT.vercel.app` ← replace after deploying · **Data:** synthetic, every name, email and phone is invented

## The business and the problem

Glow Beauty is a small cosmetics retailer with one store in Madrid (Malasaña) and an online shop. Customer data arrives through three channels that do not talk to each other:

| Source | What it carries | What it lacks |
|---|---|---|
| Online shop export | email, name, phone (sometimes), city, newsletter opt-in | nothing about the store |
| Till (POS) in the store | loyalty card *or* a phone, product, amount | **no email, no name** |
| Loyalty card form (paper/tablet) | card number, name, email (half the time), mobile, skin type, email and SMS consent | anything about purchases |

Today the shop cannot tell that the woman who buys serum online every six weeks is the same person who scans a card in the store. Returning customers go unrecognised, buying habits are invisible, and campaigns go to the wrong people or to people who never agreed to receive them. This CRM unifies the three sources under **one identifier minted by the CRM**, records which consent covers which channel, and turns that into audiences the shop can act on on Monday morning.

## The model in one picture

```
 source_online_orders ─┐                                       ┌─ interaction (purchases, signups; dated)
 source_pos_tickets ───┼─► contact_source_link ─► contact ◄────┼─ consent_event (per channel, dated; latest wins)
 source_loyalty_signups┘   (rule + score)       (contact_id)   ├─ contact_identifier (every email/phone/card used)
                                                   ▲  merged_into → survivor (dead ids kept)
                                    segment (a rule, not a list) ─┘   product_catalog (how long each product lasts)
```

The full page with keys, cardinality and the rule is in [`docs/data-model.md`](docs/data-model.md) and live at `/model`.

## The identity rule in five lines

1. **Same normalised email → same person.** Unless the first name differs and no phone is shared: then it is a family address, and the rule refuses.
2. **Different emails but the same phone and the same first name → merged and flagged.** The losing id survives, pointing at the winner.
3. **No email: a phone that matches exactly one person,** or a till ticket with a **loyalty card** issued on the form → same person.
4. **Same name and city, nothing else → never merged.** It goes to a review queue for a human.
5. **Nothing matched → a new person,** and rows with no usable key at all (anonymous tickets) stay unresolved and are counted.

**Of 1,773 source rows:** 11 exact duplicates, 811 resolved on email, 4 refused (shared family email), 16 merged on phone and flagged, 40 resolved on phone, 629 on loyalty card, 15 queued for review on name + city, 110 new people, **137 unresolved** (124 anonymous till tickets).
→ **574 customer records** as the three systems count them are **458 real people**; 12 identities were merged.

**Checked against the answer key** (`npm run evaluate`, ground truth written by the data generator): **0 false merges**. 12 people are still split in two; 11 of them are already waiting in the review queue (10 lost-card re-signups and one customer who left neither email nor phone on the form). Of the 19 pairs in the queue, 8 really are different people. That is why name matching is a queue and not a merge.

## The six quality numbers (live at `/quality`)

| Number | Value | Of |
|---|---:|---:|
| Contacts with a usable email | 362 (79.0%) | 458 contacts |
| Contacts with consent (email or SMS) | 298 (65.1%) | 458 contacts |
| Duplicates found and merged | 116 (20.2%) | 574 records in the three systems |
| Source rows left unresolved | 137 (7.7%) | 1,773 source rows |
| No interaction in 24 months | 80 (17.5%) | 458 contacts |
| Reachable on no channel | 185 (40.4%) | 458 contacts |

Every number is measured against **10 Dec 2026**, the date of the extracts (`crm_settings.as_of_date`), so the figures do not drift after hand-in and anybody can reproduce them.

**What the shop should do about it:** 8% of revenue sits on till tickets with no card and no phone. Asking for the card (or a phone for the digital receipt) at the till is the cheapest growth lever in this dataset.

## Activation

Two working segments and one journey trigger, specified in [`docs/activation-plan.md`](docs/activation-plan.md) and live at `/activation`:
- **Replenishment reminder:** the product they bought runs out now (serum 45 days, cleanser 60, sunscreen 90…).
- **Reactivation:** consented customers silent for 9 to 18 months, with a defined stop.
- **Journey: second-purchase onboarding.** Trigger: the first purchase. Entry on day 30 without a second purchase. Control group: 20% by hash of the contact id.

Consent cannot be switched off. It is enforced inside the database function every audience goes through (`segment_members`), not in the form.

## What I would build next

1. A review screen to accept or reject queued pairs (and the "unmerge" button the link table already makes possible).
2. A digital receipt at the till to turn anonymous tickets into identified ones.
3. Re-permission flow for the 66 people whose email consent is more than two years old.

---

## For the technical reader

Next.js (App Router, TypeScript, Tailwind) on Vercel · Postgres on Supabase · no ORM, plain SQL with [`postgres`](https://github.com/porsager/postgres) from server code only.

| Path | What |
|---|---|
| `supabase/schema.sql` | every table, the `contact_profile` view (derived attributes), `segment_members()` (audiences + consent) |
| `supabase/quality.sql` | the SQL behind the six quality numbers |
| `lib/normalise.ts` (+ tests) | pure normalisers: null instead of guessing |
| `lib/resolution.ts` (+ tests) | the identity rule, pass by pass |
| `scripts/generate-data.ts` | the three CSVs with defects injected on purpose → `data/INJECTED_DEFECTS.md` |
| `scripts/load.ts` · `resolve.ts` · `evaluate.ts` | load raw rows, resolve (idempotent), check against ground truth |
| `app/` | the screens: contacts, contact detail, segments, activation, quality, model |

```bash
cp .env.example .env.local      # paste your Supabase connection string
npm install
npm test                         # 19 unit tests
npm run db:setup                 # schema → load → resolve → seed segments → evaluate
npm run dev
```

No Node at hand? Run `supabase/schema.sql`, then `seed-1-raw-sources.sql`, then `seed-2-golden-record.sql` in the Supabase SQL Editor: same database, same numbers.

Security: the database is reached only from server code through `DATABASE_URL`. Row Level Security is on for every table with no policies, so Supabase's public API (anon key) reads nothing. `.env.local` is git-ignored.

Docs: [data model](docs/data-model.md) · [activation plan](docs/activation-plan.md) · [AI log](docs/ai-log.md) · [video script](docs/video-script.md)
