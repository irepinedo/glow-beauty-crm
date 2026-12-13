# Activation plan · Glow Beauty

Counts are as of 10 Dec 2026 and live at `/activation`. Every audience goes through `segment_members()`, which only returns people with consent **and** a usable address for the chosen channel. There is no criterion that switches that off.

## Segment 1 · Replenishment reminder (working)

- **Data condition:** the last replenishable product they bought runs out between 21 days ago and 7 days from now (`purchase date + product_catalog.replenish_days`). Email consent.
- **Rule stored:** `{"channel":"email","replenishment_due":true}` → **12 people**
- **Action:** email naming the exact product and category, timed to their own cycle. No discount: they need it anyway.
- **Success:** repurchase of the same category within 21 days, vs. people due the month before.
- **Export:** contact_id, first_name, email, favourite_category, replenish_category, replenish_due. Nothing else.

## Segment 2 · Reactivation, 9 to 18 months silent (working)

- **Data condition:** lifecycle = lapsed, last purchase 270–540 days ago, email consent.
- **Rule stored:** `{"channel":"email","lifecycle":["lapsed"],"min_days_since_purchase":270,"max_days_since_purchase":540}` → **32 people**
- **Action:** two emails 10 days apart (news in their favourite category, then one offer).
- **Defined stop / suppression:** anyone who ignores both is suppressed from marketing for 6 months. Beyond 18 months silent they are not reactivated: they belong to the stale base.
- **Success:** purchase within 30 days vs. a 20% hold-out of the same segment.

## Journey trigger · Second-purchase onboarding (specified)

| | |
|---|---|
| **Event that starts it** | A contact's first purchase (online order or till ticket). |
| **Who enters** | On day 30 after the first purchase: still exactly one purchase, email consent, usable email. Today: 4 people (`{"channel":"email","min_purchases":1,"max_purchases":1,"min_days_since_purchase":30,"max_days_since_purchase":60}`). |
| **Who is excluded** | Anyone who buys again (exits immediately) · no consent or no usable email (enforced by the query) · merged/dead ids · contacts in the review queue · anyone who got another campaign in the last 7 days. |
| **Messages** | Day 30: how to use what they bought + the product that pairs with it. Day 45: 10% off the second order, 14 days. Exit on purchase or day 60. |
| **Control group** | 20% of entrants, `abs(hashtext(contact_id || 'onboarding-v1')) % 100 < 20`. Stable, reproducible, unrelated to behaviour. They get nothing from this journey. |
| **How we know it worked** | Second-purchase rate within 90 days of the first purchase, treatment vs. control. Historical baseline: 154 of 380 first-time buyers (40.5%) bought again within 90 days. The treatment arm has to beat that net of the discount cost. |
| **Volume** | 139 first purchases in the last 12 months, 67 reachable by email: read the result after two quarters. |

## Also built as segments
- Prospects with consent who never bought (34), the only audience where a discount is justified.
- Top decile by value (23): early access, no discount.
- Re-permission: email consent older than 2 years (66).
