# 3-minute video · script

Screen share of the **live Vercel URL** (not localhost). Rehearse once. Part 3 is said with the code closed.

**0:00–0:20 · The business and the problem** (overview page)
"Glow Beauty sells cosmetics in a store in Madrid and online. Its customers live in three systems: online orders, the till, and paper loyalty cards. 574 customer records, but only 458 real people, and nobody could tell them apart."

**0:20–1:10 · One person, three sources** (open `/contacts/155`)
"Contact 155 was merged, and its old id still works: it lands on 26, Olga. Here are her six source rows: the loyalty form with one email, an online order with a different email, and four till tickets with no email at all, only her card. Each row says which rule attached it. The online order was a separate person until the phone matched: different email, same phone, same first name. That merge is flagged, and the old id is kept pointing here, so I can undo it."

**1:10–2:10 · The identity rule, from memory**
"Strongest signal first. One: same normalised email. Two: different emails but the same phone and the same first name, merged and flagged. Three: no email, a phone that matches exactly one person. Four: a till ticket with a loyalty card. Five: same name and city only, never merged, goes to a review queue. Six: nothing matched, a new person. Anonymous tickets stay unresolved and are counted.
What it refuses: a family email. A mother and daughter share one address; different first names, no phone in common, so they stay two people with two consents. And name plus city: I checked against my answer key and 8 of the 19 pairs in the queue are different people. Automatic fuzzy merging would have destroyed them. Result: zero false merges."

**2:10–2:50 · One quality number and what to do** (`/quality`)
"7.7% of source rows are unresolved, almost all anonymous till tickets: about 8% of revenue with no customer behind it. The cheapest fix is asking for the card or a phone for a digital receipt at the till."

**2:50–3:00 · Segments** (`/segments`)
"Segments are saved as rules, not lists. Reopening one re-runs it. And consent isn't a checkbox: it's enforced in the database query, so nobody without consent can end up in an export."
