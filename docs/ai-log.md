# AI log

> **Draft. Rewrite it in your own words before handing in.** Sections 1–3 list things that really happened while Claude (Anthropic) generated this codebase. Section 4 only you can write. Add whatever you change or fix yourself from here on: that is the part that earns marks.

**Tools used:** Claude (Anthropic): data model critique, data generator, normalisation and resolution code, screens, docs. Supabase, Vercel, GitHub. *(Add anything else you use.)*

## 1. What I asked for and got straight away
- Pure normalisation functions that return `null` instead of guessing (email, Spanish phone, name, both date formats, decimal-comma amounts), with tests for the ugly cases: `31/02/2025`, `pau@@mail.test`, a phone typed into the name field.
- The schema shape from the brief adapted to a cosmetics shop: three raw sources, contact, link table, interactions, plus a consent history table and a product catalogue with replenishment days.
- A seeded generator that injects defects on purpose and **writes the answer key at the same time**, so every count can be checked.

## 2. What it got confidently wrong, and how it was caught
- **The name+city pass silently under-counted.** The first version ran pass 5 (same name and city → review) *before* pass 6 (create new people). A customer who signed a second loyalty card was compared only against people who already existed, and her first card was itself created in pass 6 a moment later, so the pair was never seen. The run reported **6** review pairs where the injected defects said **13**. Nothing errored; the number simply looked plausible. It was caught only because `npm run evaluate` compares against the ground truth, and the missed people all carried the tag `second_card`. Fix: passes 5 and 6 run together, oldest row first. Result: 15 pairs (13 expected + 2 genuine coincidences: different people with the same name in the same town).
- **The defect list described intentions, not facts.** The generator's label promised 15 customers who opted in and later opted out; only 7 had enough orders for that to be possible. Because the counts are written from what was actually injected, the file says 7. A hand-written defect list would have said 15, and the consent numbers would have looked "wrong" for no reason.
- **Layout broke silently** after a Tailwind version change: grid templates written as `grid-cols-[1fr,320px]` (v3 syntax) are ignored in Tailwind v4, which needs `grid-cols-[1fr_320px]`. The build passed. A screenshot of the contact page showed the consent table spilling out of its card.

## 3. What was written or fixed by hand
- *(Yours: what you changed after reading the code, the Supabase setup, the env variables in Vercel, anything you debugged.)*
- Decisions taken, not generated: the email shared by a mother and daughter is **not** merged; name+city is a **queue**, never a merge; a phone typed into the name field is **not** rescued; recency is measured against the extract date (10 Dec 2026), not `now()`, so the numbers are reproducible.

## 4. One thing I now understand that I did not before
*(Write this yourself. For example: why the link table is what makes a merge reversible, or why a plausible number is more dangerous than an error.)*
