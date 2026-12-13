# Injected defects (ground truth)

Written by `scripts/generate-data.ts` at generation time, from what it actually injected.
This is the answer key the identity rule is checked against (`npm run evaluate`).

- online_orders.csv: 686 rows
- pos_tickets.csv: 825 rows
- loyalty_signups.csv: 262 rows
- **total source rows: 1773**
- real people behind them: 447 (plus anonymous till tickets)

| Defect | Count |
|---|---:|
| people with two different emails for the same phone (expect: merged on phone, flagged) | 12 |
| people using a +tag address online and the plain address in store (expect: merged on email) | 6 |
| family members sharing one email with a different name and phone (expect: NOT merged, review) | 4 |
| people who signed a second loyalty card with a new phone and no email (expect: review queue, same person) | 10 |
| different people with the same name and city (expect: review queue, NOT the same person) | 3 |
| online orders with an empty email but a phone (expect: resolved on phone) | 25 |
| online orders with a malformed email and a phone (expect: email null, resolved on phone) | 5 |
| online orders with no usable email and no phone (expect: unresolved) | 3 |
| loyalty forms with the phone typed into the name field (expect: name null, phone not rescued) | 8 |
| loyalty forms with an impossible signup date (expect: date null, consent unprovable) | 5 |
| till tickets with an impossible date (expect: date null, no interaction) | 3 |
| till tickets with a mistyped loyalty card, invalid shape (expect: unresolved) | 7 |
| till tickets with a well-formed card number that was never issued (expect: unresolved) | 3 |
| anonymous till tickets with no card and no phone (expect: unresolved) | 120 |
| exact duplicate rows in online_orders (expect: linked, not counted twice) | 6 |
| exact duplicate rows in pos_tickets (expect: linked, not counted twice) | 9 |
| customers who opted in and later opted out (expect: not reachable by email) | 7 |
| loyalty forms with consent typed as s / Sí / SI / n / No instead of S / N | 20 |
| online orders whose email has uppercase letters or stray spaces | 361 |
| loyalty forms whose email has uppercase letters or stray spaces | 106 |

Also present everywhere, not counted row by row: phone numbers in 8 different formats,
names in UPPERCASE without accents on the paper form, dates as yyyy-mm-ddTHH:MM:SS online
and dd/mm/yyyy at the till and on the form, amounts with a decimal comma at the till.
