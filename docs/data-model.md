# Data model · Glow Beauty CRM

**What a customer is:** one human being, customer or prospect. Not an email, not a loyalty card, not a household. Prospects (signed a card at a masterclass, never bought) live in the same table as buyers; the derived `lifecycle_stage` tells them apart.

## Diagram

```mermaid
erDiagram
  source_online_orders   ||--o| contact_source_link : "resolved by"
  source_pos_tickets     ||--o| contact_source_link : "resolved by"
  source_loyalty_signups ||--o| contact_source_link : "resolved by"
  contact ||--o{ contact_source_link : "has"
  contact ||--o{ contact_identifier : "is found by"
  contact ||--o{ interaction : "did"
  contact ||--o{ consent_event : "stated"
  contact |o--o{ contact : "merged_into (dead → survivor)"
  contact ||--o{ contact_merge : "survived"
  contact ||--o{ review_queue : "candidate pair"
  product_catalog ||--o{ interaction : "sku"
  segment }o..o{ contact : "rule evaluated live"
```

## Tables

| Table | One row is | Key | Important fields |
|---|---|---|---|
| `source_online_orders` | one online order, as exported | `raw_id` (+ unique file, line) | order_id, customer_email, first_name, last_name, phone, city, ordered_at, sku, amount_eur, email_marketing (all text, untouched) |
| `source_pos_tickets` | one till ticket | `raw_id` | ticket_id, sold_at, loyalty_card, customer_phone, sku, amount_eur. **No email, no name** |
| `source_loyalty_signups` | one loyalty card form | `raw_id` | card_number, full_name, email, mobile, city, skin_type, signed_up_on, consent_email, consent_sms |
| `contact` | one person | **`contact_id`** minted by the CRM | email_norm, phone_norm, names, city, skin_type, created_by, **merged_into** |
| `contact_identifier` | one key a person has used | (kind, value, contact) | kind = email / phone / loyalty_card |
| `contact_source_link` | one source row resolved into one person | link_id; **unique (source_name, source_row_id)** | contact_id, match_method, match_pass, match_score, flagged, original_contact_id |
| `contact_merge` | one dead identifier | merge_id | loser_id, survivor_id, rule, evidence |
| `review_queue` | one pair the rule refused to merge | review_id | contact_id, candidate_contact_id, reason, evidence |
| `interaction` | one dated purchase or signup | interaction_id; unique (source, record id) | contact_id, occurred_at, type, sku, amount_eur, channel |
| `consent_event` | one dated consent statement | consent_event_id | contact_id, channel (email/sms), granted, stated_at, source |
| `product_catalog` | one product | sku | category, price, **replenish_days** (business layer) |
| `segment` | one saved **rule** | segment_id | name, **criteria jsonb** |

Derived attributes are a view, `contact_profile`, never typed in: purchases (frequency), total_spend and value decile (value), days since last purchase (recency), online/store split, favourite category, replenishment due date, lifecycle stage, current consent per channel, reachability.

## Relationships, out loud

- One contact has many interactions; one interaction belongs to exactly one contact.
- One contact has many source links; one source row resolves to **at most one** contact.
- Source tables never point at a contact. They are joined only through `contact_source_link`, because the join is a decision and decisions get recorded.
- One contact has many identifiers. One person used three emails; the same email can sit on two contacts only when the rule refused to merge them.
- A merge never deletes: the loser keeps its row with `merged_into` = survivor, its links keep `original_contact_id`. Old ids still resolve (`/contacts/155` lands on `#26`) and the merge can be undone.

## Business layer (why it is there)

- **`product_catalog.replenish_days`**: in cosmetics the next sale is predictable. A 30 ml serum lasts about 45 days. Without this, there is no replenishment reminder.
- **`skin_type`** from the loyalty form: segmentation for skincare launches.
- **Two consent channels** (email, SMS), because the paper form asks for both separately.

## The identity rule

Normalisation first, on the way in, never in place: email trimmed, lowercased, "+tag" removed (dots kept); phones to `+34XXXXXXXXX`; names lowercased without accents (anything with digits is not a name); both date formats to one type, impossible dates rejected. Anything unparseable becomes null and is counted.

| Pass | Rule | Decision | Score | Rows |
|---|---|---|---:|---:|
| 0 | Identical to an earlier row of the same file | same person, not counted twice | — | 11 |
| 1 | Same normalised email | merge | 1.00 | 811 |
| 1 | …but different first name and no phone in common | **refused**: new contact + review | 0.50 | 4 |
| 2 | Different emails, same phone, same first name | merge, keep dead id, flag | 0.80 | 16 |
| 3 | No email, phone matches exactly one contact | merge | 0.95 | 40 |
| 4 | Till ticket with an issued loyalty card | merge | 1.00 | 629 |
| 5 | Same full name + city, nothing else | **not merged**: new contact + review | 0.50 | 15 |
| 6 | Nothing matched | new person | — | 110 |
| — | No usable key (anonymous ticket, unknown card, no email/phone) | unresolved, counted | — | 137 |
| | **Source rows** | | | **1,773** |

Passes run in order; a row resolved earlier is never reconsidered; every decision writes a link row. Running it twice changes nothing (idempotent).

**Result against the answer key:** 0 false merges · 12 people still split, 11 of them already in the review queue · review queue: 19 pairs, 11 same person, 8 different people.
