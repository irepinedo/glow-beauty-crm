// Generates the three synthetic source files for Glow Beauty, with defects
// injected ON PURPOSE, plus the ground truth used to check the identity rule.
//
//   npm run data:generate
//
// Everything is invented. Emails use reserved/non-routable domains (.test and
// example.com) so no address can belong to a real person. The generator is
// seeded, so it produces exactly the same files every time.

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const OUT = join(process.cwd(), "data");
const GT = join(OUT, "ground_truth");
mkdirSync(GT, { recursive: true });

// ── seeded random ─────────────────────────────────────────────
let seed = 20261210;
function rnd() {
  seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const int = (a: number, b: number) => a + Math.floor(rnd() * (b - a + 1));
const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(rnd() * xs.length)];
const chance = (p: number) => rnd() < p;
function shuffle<T>(xs: T[]): T[] {
  for (let i = xs.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [xs[i], xs[j]] = [xs[j], xs[i]]; }
  return xs;
}

// ── reference data ────────────────────────────────────────────
const FIRST_F = ["María", "Lucía", "Paula", "Sofía", "Martina", "Carmen", "Ana", "Laura", "Marta", "Elena", "Irene", "Sara", "Alba", "Noelia", "Begoña", "Inés", "Nuria", "Cristina", "Raquel", "Rocío", "Pilar", "Julia", "Claudia", "Nerea", "Ainhoa", "Patricia", "Silvia", "Lorena", "Beatriz", "Mónica", "Andrea", "Verónica", "Eva", "Teresa", "Celia", "Leire", "Aitana", "Valeria", "Jimena", "Olga"];
const FIRST_M = ["Javier", "Pablo", "Daniel", "Álvaro", "Sergio", "David", "Adrián", "Iván", "Jorge", "Rubén", "Óscar", "Hugo", "Marcos", "Raúl", "Andrés"];
const LAST = ["García", "Fernández", "González", "Rodríguez", "López", "Martínez", "Sánchez", "Pérez", "Gómez", "Martín", "Jiménez", "Ruiz", "Hernández", "Díaz", "Moreno", "Muñoz", "Álvarez", "Romero", "Alonso", "Gutiérrez", "Navarro", "Torres", "Domínguez", "Vázquez", "Ramos", "Gil", "Ramírez", "Serrano", "Blanco", "Molina", "Morales", "Suárez", "Ortega", "Delgado", "Castro", "Ortiz", "Rubio", "Marín", "Sanz", "Núñez", "Iglesias", "Medina", "Garrido", "Cortés", "Castillo", "Santos", "Lozano", "Guerrero", "Cano", "Prieto", "Méndez", "Cruz", "Calvo", "Gallego", "Vidal", "León", "Herrera", "Peña", "Ibáñez", "Cabrera"];
const CITY_STORE = ["Madrid", "Madrid", "Madrid", "Madrid", "Alcobendas", "Getafe", "Pozuelo de Alarcón", "Leganés"];
const CITY_ONLINE = ["Madrid", "Barcelona", "Valencia", "Sevilla", "Zaragoza", "Málaga", "Bilbao", "Valladolid", "Murcia", "Palma", "Alicante", "Granada", "A Coruña", "Santander", "Pamplona"];
const DOMAINS = ["mail.test", "correo.test", "buzon.test", "example.com"];
const SKIN = ["seca", "grasa", "mixta", "normal", "sensible"];

type Sku = { sku: string; product: string; category: string; price: number; repl: number | null };
const CATALOG: Sku[] = [
  ["SK-CLN-01", "Gel limpiador suave 200ml", "skincare", 14.95, 60],
  ["SK-CLN-02", "Agua micelar 400ml", "skincare", 11.5, 60],
  ["SK-MOI-01", "Crema hidratante ácido hialurónico 50ml", "skincare", 29.9, 60],
  ["SK-MOI-02", "Crema de noche reparadora 50ml", "skincare", 34.5, 75],
  ["SK-SER-01", "Sérum vitamina C 30ml", "skincare", 39.0, 45],
  ["SK-SER-02", "Sérum retinol 0,3% 30ml", "skincare", 42.0, 45],
  ["SK-SPF-01", "Protector solar facial SPF50 50ml", "skincare", 24.9, 90],
  ["SK-EYE-01", "Contorno de ojos 15ml", "skincare", 27.5, 90],
  ["MK-FDT-01", "Base de maquillaje fluida", "makeup", 32.0, 120],
  ["MK-MSC-01", "Máscara de pestañas volumen", "makeup", 18.9, 90],
  ["MK-LIP-01", "Barra de labios mate", "makeup", 16.5, null],
  ["MK-LIP-02", "Bálsamo labial con color", "makeup", 9.95, null],
  ["MK-PAL-01", "Paleta de sombras nude", "makeup", 38.0, null],
  ["MK-CON-01", "Corrector alta cobertura", "makeup", 19.5, 120],
  ["FR-EDP-01", "Eau de parfum floral 50ml", "fragrance", 64.0, null],
  ["FR-EDT-01", "Eau de toilette cítrica 100ml", "fragrance", 48.0, null],
  ["FR-MST-01", "Bruma corporal perfumada", "fragrance", 15.9, null],
  ["HC-SHP-01", "Champú sin sulfatos 250ml", "haircare", 13.9, 45],
  ["HC-MSK-01", "Mascarilla capilar nutritiva", "haircare", 17.5, 60],
  ["HC-OIL-01", "Aceite capilar de argán", "haircare", 22.0, 90],
  ["BC-LOT-01", "Loción corporal hidratante 400ml", "bodycare", 12.95, 60],
  ["BC-SCR-01", "Exfoliante corporal de azúcar", "bodycare", 16.0, null],
  ["BC-HND-01", "Crema de manos 75ml", "bodycare", 8.5, 45],
  ["GF-SET-01", "Set regalo rutina facial", "skincare", 59.0, null],
].map(([sku, product, category, price, repl]) => ({ sku, product, category, price, repl } as Sku));

// ── helpers that create realistic mess ────────────────────────
const AS_OF = new Date(Date.UTC(2026, 11, 10));
const START = new Date(Date.UTC(2023, 0, 9));
const DAY = 86400000;
const dayOffset = (d: Date) => Math.floor((d.getTime() - START.getTime()) / DAY);
const fromOffset = (o: number) => new Date(START.getTime() + o * DAY + int(9, 20) * 3600000 + int(0, 59) * 60000);
const TOTAL_DAYS = dayOffset(AS_OF) - 1;
const p2 = (n: number) => String(n).padStart(2, "0");
const iso = (d: Date) => `${d.getUTCFullYear()}-${p2(d.getUTCMonth() + 1)}-${p2(d.getUTCDate())}T${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}:${p2(d.getUTCSeconds())}`;
const dmyHM = (d: Date) => `${p2(d.getUTCDate())}/${p2(d.getUTCMonth() + 1)}/${d.getUTCFullYear()} ${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}`;
const dmy = (d: Date) => `${p2(d.getUTCDate())}/${p2(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`;
const strip = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "");

function phoneVariant(digits: string): string {
  const [a, b, c] = [digits.slice(0, 3), digits.slice(3, 6), digits.slice(6)];
  return pick([
    digits, digits, `${a} ${b} ${c}`, `${a}-${b}-${c}`, `+34 ${a} ${b} ${c}`, `+34${digits}`,
    `0034${digits}`, `(+34) ${a} ${b.slice(0, 2)} ${b.slice(2)}${c.slice(0, 1)} ${c.slice(1)}`,
  ]);
}
function emailVariant(e: string): string {
  return pick([e, e, e, e.toUpperCase(), e[0].toUpperCase() + e.slice(1), ` ${e}`, `${e} `]);
}
function nameVariantForm(full: string): string {
  // paper form typed by staff: often UPPERCASE and without accents
  return pick([full, full, strip(full).toUpperCase(), full.toUpperCase(), `${full} `]);
}

const usedPhones = new Set<string>();
function newPhone(): string {
  for (;;) { const p = `6${int(0, 9)}${String(int(0, 9999999)).padStart(7, "0")}`; if (!usedPhones.has(p)) { usedPhones.add(p); return p; } }
}
const usedEmails = new Set<string>();
function newEmail(first: string, last: string): string {
  const f = strip(first).toLowerCase().replace(/\s/g, ""), l = strip(last).toLowerCase().replace(/\s/g, "");
  const dom = pick(DOMAINS);
  const forms = [`${f}.${l}`, `${f}${l}`, `${f}.${l}${int(1, 99)}`, `${f[0]}${l}`, `${f}_${l}`, `${f}${int(70, 99)}`];
  for (;;) { const e = `${pick(forms)}@${dom}`; if (!usedEmails.has(e)) { usedEmails.add(e); return e; } }
}
let cardSeq = 1000;
const newCard = () => `GB${String(++cardSeq * 7 % 1000000).padStart(6, "0")}`;

// ── people (ground truth) ─────────────────────────────────────
type Person = {
  pid: string; type: string; first: string; last: string; city: string; phone: string; email: string;
  skin: string; tags: string[];
};
const people: Person[] = [];
let pidSeq = 0;
function person(type: string, opts: Partial<Person> = {}): Person {
  const female = chance(0.85);
  const first = opts.first ?? (female ? pick(FIRST_F) : pick(FIRST_M));
  const last = opts.last ?? `${pick(LAST)}${chance(0.35) ? " " + pick(LAST) : ""}`;
  const store = ["store", "omni", "phone_only", "prospect", "namesake"].includes(type);
  const p: Person = {
    pid: `P${String(++pidSeq).padStart(4, "0")}`, type, first, last,
    city: opts.city ?? (store ? pick(CITY_STORE) : pick(CITY_ONLINE)),
    phone: newPhone(), email: newEmail(first, last.split(" ")[0]), skin: pick(SKIN), tags: [],
  };
  people.push(p);
  return p;
}
for (let i = 0; i < 170; i++) person("online");
for (let i = 0; i < 110; i++) person("store");
for (let i = 0; i < 90; i++) person("omni");
for (let i = 0; i < 25; i++) person("phone_only");
for (let i = 0; i < 45; i++) person("prospect");

// ── rows ──────────────────────────────────────────────────────
type Row = Record<string, string>;
type GtRow = { source: string; line: number; record_id: string; person_id: string; note: string };
const orders: Row[] = [], tickets: Row[] = [], signups: Row[] = [];
const gt: GtRow[] = [];
const defects: Record<string, number> = {};
const bump = (k: string, n = 1) => { defects[k] = (defects[k] ?? 0) + n; };

let orderSeq = 100200, ticketSeq = 500000;
function addOrder(p: Person | null, when: Date, o: Partial<Row> = {}, note = "") {
  const s = pick(CATALOG);
  const row: Row = {
    order_id: `WEB-${++orderSeq}`,
    customer_email: p ? emailVariant(p.email) : "",
    first_name: p ? p.first : "", last_name: p ? p.last : "",
    phone: p && chance(0.7) ? phoneVariant(p.phone) : "",
    city: p ? p.city : "",
    ordered_at: iso(when), sku: s.sku, product: s.product,
    amount_eur: (s.price * pick([1, 1, 1, 1, 2]) * (chance(0.15) ? 0.85 : 1)).toFixed(2),
    email_marketing: "", ...o,
  };
  orders.push(row);
  gt.push({ source: "online_orders", line: orders.length, record_id: row.order_id, person_id: p?.pid ?? "", note });
  return row;
}
function addTicket(p: Person | null, when: Date, o: Partial<Row> = {}, note = "") {
  const s = pick(CATALOG);
  const row: Row = {
    ticket_id: `T-MAD-${++ticketSeq}`, sold_at: dmyHM(when), store: "MAD-01 Malasaña",
    loyalty_card: "", customer_phone: "", sku: s.sku, product: s.product,
    amount_eur: s.price.toFixed(2).replace(".", ","), ...o,
  };
  tickets.push(row);
  gt.push({ source: "pos_tickets", line: tickets.length, record_id: row.ticket_id, person_id: p?.pid ?? "", note });
  return row;
}
function addSignup(p: Person, when: Date, o: Partial<Row> = {}, note = "") {
  const ce = chance(0.65), cs = chance(0.4);
  const row: Row = {
    card_number: newCard(), full_name: nameVariantForm(`${p.first} ${p.last}`), email: "",
    mobile: phoneVariant(p.phone), city: p.city, skin_type: p.skin, signed_up_on: dmy(when),
    consent_email: ce ? "S" : "N", consent_sms: cs ? "S" : "N", ...o,
  };
  signups.push(row);
  gt.push({ source: "loyalty_signups", line: signups.length, record_id: row.card_number, person_id: p.pid, note });
  return row;
}

// purchase timeline: a start day, a rhythm, and maybe a stop (lapsed customers)
function timeline(n: number, earliest = 0): Date[] {
  const start = int(earliest, TOTAL_DAYS - 20);
  const lapsed = chance(0.3);
  const end = lapsed ? Math.min(TOTAL_DAYS, start + int(30, 500)) : TOTAL_DAYS;
  const ds: number[] = [];
  for (let i = 0; i < n; i++) ds.push(int(start, Math.max(start, end)));
  return ds.sort((a, b) => a - b).map(fromOffset);
}

const cardOf = new Map<string, string>();     // pid → current card
const firstOrderDay = new Map<string, number>();

// online-only customers
for (const p of people.filter(p => p.type === "online")) {
  const ds = timeline(pick([1, 1, 1, 2, 2, 3, 4, 5, 6]));
  firstOrderDay.set(p.pid, dayOffset(ds[0]));
  ds.forEach((d, i) => addOrder(p, d, { email_marketing: i === 0 ? (chance(0.55) ? "opt_in" : "") : "" }));
}
// store customers with a loyalty card (half of them leave an email on the form)
for (const p of people.filter(p => p.type === "store")) {
  const ds = timeline(pick([1, 2, 2, 3, 3, 4, 5, 7]));
  const su = addSignup(p, ds[0], { email: chance(0.5) ? emailVariant(p.email) : "" });
  cardOf.set(p.pid, su.card_number);
  ds.forEach(d => addTicket(p, d, { loyalty_card: su.card_number }));
}
// omnichannel: online orders + card + till
for (const p of people.filter(p => p.type === "omni")) {
  const dsO = timeline(pick([1, 2, 2, 3, 4]));
  firstOrderDay.set(p.pid, dayOffset(dsO[0]));
  dsO.forEach((d, i) => addOrder(p, d, { email_marketing: i === 0 ? (chance(0.6) ? "opt_in" : "") : "" }));
  const dsT = timeline(pick([1, 2, 3, 4]));
  const su = addSignup(p, dsT[0], { email: chance(0.7) ? emailVariant(p.email) : "" });
  cardOf.set(p.pid, su.card_number);
  dsT.forEach(d => addTicket(p, d, { loyalty_card: su.card_number }));
}
// phone-only till customers: give a number at the till, never a card or an email
for (const p of people.filter(p => p.type === "phone_only")) {
  timeline(pick([1, 2, 3, 4])).forEach(d => addTicket(p, d, { customer_phone: phoneVariant(p.phone) }));
}
// prospects: signed a card at a masterclass, never bought
for (const p of people.filter(p => p.type === "prospect")) {
  addSignup(p, fromOffset(int(0, TOTAL_DAYS - 5)), { email: emailVariant(p.email), consent_email: chance(0.8) ? "S" : "N" }, "prospect: masterclass signup");
}

// ── deliberate defects ────────────────────────────────────────
const omni = people.filter(p => p.type === "omni");
const store = people.filter(p => p.type === "store");
const online = people.filter(p => p.type === "online");

// D1. 12 people use one email online and another on the loyalty form, same phone
for (const p of shuffle([...omni]).slice(0, 12)) {
  const su = signups.find(r => r.card_number === cardOf.get(p.pid))!;
  const other = newEmail(p.first, p.last.split(" ")[0] + "x");
  su.email = emailVariant(other);
  su.mobile = phoneVariant(p.phone);
  // make sure at least one online order carries the phone, so the link is provable
  const o = orders.find(r => gt.find(g => g.source === "online_orders" && g.record_id === r.order_id)?.person_id === p.pid)!;
  o.phone = phoneVariant(p.phone);
  p.tags.push("two_emails_same_phone");
  bump("people with two different emails for the same phone (expect: merged on phone, flagged)");
}
// D2. 6 people use a +tag sub-address online only
for (const p of shuffle(omni.filter(p => !p.tags.length)).slice(0, 6)) {
  const [l, d] = p.email.split("@");
  for (const r of orders) if (gt.find(g => g.record_id === r.order_id)?.person_id === p.pid) r.customer_email = `${l}+glow@${d}`;
  const su = signups.find(r => r.card_number === cardOf.get(p.pid))!;
  su.email = p.email;
  p.tags.push("plus_tag");
  bump("people using a +tag address online and the plain address in store (expect: merged on email)");
}
// D3. 4 daughters who wrote their mother's email on the loyalty form
{
  const mothers = shuffle(online.filter(p => (firstOrderDay.get(p.pid) ?? 9999) < TOTAL_DAYS - 200)).slice(0, 4);
  for (const m of mothers) {
    const d = person("store", { last: m.last, city: "Madrid", first: pick(FIRST_F.filter(f => f !== m.first)) });
    d.tags.push("shared_family_email"); m.tags.push("shared_family_email_owner");
    const day = int((firstOrderDay.get(m.pid) ?? 0) + 30, TOTAL_DAYS - 60);
    const su = addSignup(d, fromOffset(day), { email: emailVariant(m.email) }, `daughter of ${m.pid}, uses mother's email`);
    cardOf.set(d.pid, su.card_number);
    for (let i = 0; i < int(1, 3); i++) addTicket(d, fromOffset(int(day, TOTAL_DAYS)), { loyalty_card: su.card_number });
    bump("family members sharing one email with a different name and phone (expect: NOT merged, review)");
  }
}
// D4. 10 people lost their card and signed again: new card, new phone, no email
for (const p of shuffle(store.filter(p => !p.tags.length)).slice(0, 10)) {
  const oldPhone = p.phone; p.phone = newPhone();
  const day = int(200, TOTAL_DAYS - 30);
  const su = addSignup(p, fromOffset(day), { email: "" }, `second card, new phone (old ${oldPhone})`);
  cardOf.set(p.pid, su.card_number);
  for (let i = 0; i < int(1, 3); i++) addTicket(p, fromOffset(int(day, TOTAL_DAYS)), { loyalty_card: su.card_number });
  p.tags.push("second_card");
  bump("people who signed a second loyalty card with a new phone and no email (expect: review queue, same person)");
}
// D5. 3 genuine namesakes: different people, same name and city as an existing customer
for (const twin of shuffle(store.filter(p => !p.tags.length)).slice(0, 3)) {
  const p = person("namesake", { first: twin.first, last: twin.last, city: twin.city });
  const day = int(100, TOTAL_DAYS - 30);
  const su = addSignup(p, fromOffset(day), { email: "" }, `namesake of ${twin.pid}, different person`);
  cardOf.set(p.pid, su.card_number);
  addTicket(p, fromOffset(int(day, TOTAL_DAYS)), { loyalty_card: su.card_number });
  p.tags.push("namesake");
  bump("different people with the same name and city (expect: review queue, NOT the same person)");
}
// D6. 25 online orders with an empty email (taken over WhatsApp) but a phone
{
  const candidates = shuffle(orders.filter(r => {
    const pid = gt.find(g => g.record_id === r.order_id)!.person_id;
    const others = orders.filter(o => o !== r && gt.find(g => g.record_id === o.order_id)!.person_id === pid && o.customer_email);
    return others.length > 0 && others.some(o => o.phone) && !people.find(x => x.pid === pid)!.tags.length;
  }));
  const usedPid = new Set<string>();
  let n = 0;
  for (const r of candidates) {
    const pid = gt.find(g => g.record_id === r.order_id)!.person_id;
    if (usedPid.has(pid)) continue; usedPid.add(pid);
    const p = people.find(x => x.pid === pid)!;
    r.customer_email = ""; r.phone = phoneVariant(p.phone); r.email_marketing = "";
    bump("online orders with an empty email but a phone (expect: resolved on phone)");
    if (++n === 25) break;
  }
}
// D7. 5 online orders with a broken email (no TLD, double @) and a phone
{
  let n = 0;
  for (const r of shuffle(orders.filter(r => r.customer_email && r.phone))) {
    const pid = gt.find(g => g.record_id === r.order_id)!.person_id;
    if (people.find(x => x.pid === pid)!.tags.length) continue;
    const [l, d] = r.customer_email.trim().toLowerCase().split("@");
    r.customer_email = n % 2 ? `${l}@@${d}` : `${l}@${d.split(".")[0]}`;
    bump("online orders with a malformed email and a phone (expect: email null, resolved on phone)");
    if (++n === 5) break;
  }
}
// D8. 3 online orders with no usable email and no phone at all
{
  let n = 0;
  for (const r of shuffle(orders.filter(r => r.customer_email && !r.phone))) {
    const pid = gt.find(g => g.record_id === r.order_id)!.person_id;
    if (people.find(x => x.pid === pid)!.tags.length) continue;
    r.customer_email = "pendiente";
    bump("online orders with no usable email and no phone (expect: unresolved)");
    if (++n === 3) break;
  }
}
// D9. 8 loyalty forms with the phone typed into the name field
{
  let n = 0;
  for (const r of shuffle(signups.filter(r => r.mobile && r.full_name))) {
    const pid = gt.find(g => g.source === "loyalty_signups" && g.record_id === r.card_number)!.person_id;
    if (people.find(x => x.pid === pid)!.tags.length) continue;
    r.full_name = r.mobile; r.mobile = "";
    bump("loyalty forms with the phone typed into the name field (expect: name null, phone not rescued)");
    if (++n === 8) break;
  }
}
// D10. 8 impossible dates (31/02, 30/02, 31/04, 31/06...)
{
  const bad = ["31/02/2025", "30/02/2024", "31/04/2025", "31/06/2024", "31/09/2025", "31/11/2024"];
  let n = 0;
  for (const r of shuffle(signups.filter(r => gt.find(g => g.record_id === r.card_number)!.note === "")).slice(0, 5)) {
    r.signed_up_on = bad[n % bad.length]; n++;
    bump("loyalty forms with an impossible signup date (expect: date null, consent unprovable)");
  }
  for (const r of shuffle(tickets.filter(r => r.loyalty_card)).slice(0, 3)) {
    r.sold_at = `${bad[n % bad.length]} 12:00`; n++;
    bump("till tickets with an impossible date (expect: date null, no interaction)");
  }
}
// D11. 10 till tickets scanned with a mistyped card
{
  for (const r of shuffle(tickets.filter(r => r.loyalty_card)).slice(0, 7)) {
    r.loyalty_card = r.loyalty_card.slice(0, 7);         // a digit missing: invalid shape
    bump("till tickets with a mistyped loyalty card, invalid shape (expect: unresolved)");
  }
  for (const r of shuffle(tickets.filter(r => r.loyalty_card.length === 8)).slice(0, 3)) {
    r.loyalty_card = `GB9${r.loyalty_card.slice(3)}`;   // right shape, card that does not exist
    bump("till tickets with a well-formed card number that was never issued (expect: unresolved)");
  }
}
// D12. 120 anonymous till tickets: no card, no phone (the real anonymous problem)
for (let i = 0; i < 120; i++) { addTicket(null, fromOffset(int(0, TOTAL_DAYS)), {}, "anonymous"); }
bump("anonymous till tickets with no card and no phone (expect: unresolved)", 120);

// D13. 15 rows that are exact duplicates (export run twice / ticket printed twice)
function dupe<T extends Row>(arr: T[], source: string, idKey: string, n: number) {
  for (const r of shuffle([...arr]).slice(0, n)) {
    arr.push({ ...r });
    const g = gt.find(x => x.source === source && x.record_id === r[idKey])!;
    gt.push({ ...g, line: arr.length, note: "exact duplicate" });
    bump(`exact duplicate rows in ${source} (expect: linked, not counted twice)`);
  }
}
dupe(orders, "online_orders", "order_id", 6);
dupe(tickets, "pos_tickets", "ticket_id", 9);

// D14. 15 customers who opted in once and later opted out online
for (const p of shuffle(online.filter(p => !p.tags.length)).slice(0, 15)) {
  const mine = orders.filter(r => gt.find(g => g.record_id === r.order_id)!.person_id === p.pid && r.customer_email);
  if (mine.length < 2) continue;
  mine[0].email_marketing = "opt_in"; mine[mine.length - 1].email_marketing = "opt_out";
  bump("customers who opted in and later opted out (expect: not reachable by email)");
}
// D15. consent typed inconsistently on the paper form
for (const r of shuffle([...signups]).slice(0, 20)) {
  r.consent_email = pick(["s", "Sí", "SI", "n", "No"]);
  bump("loyalty forms with consent typed as s / Sí / SI / n / No instead of S / N");
}

bump("online orders whose email has uppercase letters or stray spaces", orders.filter(r => r.customer_email && r.customer_email !== r.customer_email.trim().toLowerCase()).length);
bump("loyalty forms whose email has uppercase letters or stray spaces", signups.filter(r => r.email && r.email !== r.email.trim().toLowerCase()).length);

// ── write files ───────────────────────────────────────────────
function csv(rows: Row[], cols: string[]) {
  const esc = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  return [cols.join(","), ...rows.map(r => cols.map(c => esc(r[c] ?? "")).join(","))].join("\n") + "\n";
}
writeFileSync(join(OUT, "online_orders.csv"), csv(orders, ["order_id", "customer_email", "first_name", "last_name", "phone", "city", "ordered_at", "sku", "product", "amount_eur", "email_marketing"]));
writeFileSync(join(OUT, "pos_tickets.csv"), csv(tickets, ["ticket_id", "sold_at", "store", "loyalty_card", "customer_phone", "sku", "product", "amount_eur"]));
writeFileSync(join(OUT, "loyalty_signups.csv"), csv(signups, ["card_number", "full_name", "email", "mobile", "city", "skin_type", "signed_up_on", "consent_email", "consent_sms"]));
writeFileSync(join(OUT, "product_catalog.csv"), csv(CATALOG.map(c => ({ sku: c.sku, product: c.product, category: c.category, price_eur: c.price.toFixed(2), replenish_days: c.repl == null ? "" : String(c.repl) })), ["sku", "product", "category", "price_eur", "replenish_days"]));
writeFileSync(join(GT, "row_to_person.csv"), csv(gt.map(g => ({ ...g, line: String(g.line) })), ["source", "line", "record_id", "person_id", "note"]));
writeFileSync(join(GT, "people.csv"), csv(people.map(p => ({ person_id: p.pid, type: p.type, tags: p.tags.join("|") })), ["person_id", "type", "tags"]));

const total = orders.length + tickets.length + signups.length;
const md = [
  "# Injected defects (ground truth)",
  "",
  "Written by `scripts/generate-data.ts` at generation time, from what it actually injected.",
  "This is the answer key the identity rule is checked against (`npm run evaluate`).",
  "",
  `- online_orders.csv: ${orders.length} rows`,
  `- pos_tickets.csv: ${tickets.length} rows`,
  `- loyalty_signups.csv: ${signups.length} rows`,
  `- **total source rows: ${total}**`,
  `- real people behind them: ${people.length} (plus anonymous till tickets)`,
  "",
  "| Defect | Count |",
  "|---|---:|",
  ...Object.entries(defects).map(([k, v]) => `| ${k} | ${v} |`),
  "",
  "Also present everywhere, not counted row by row: phone numbers in 8 different formats,",
  "names in UPPERCASE without accents on the paper form, dates as yyyy-mm-ddTHH:MM:SS online",
  "and dd/mm/yyyy at the till and on the form, amounts with a decimal comma at the till.",
  "",
].join("\n");
writeFileSync(join(OUT, "INJECTED_DEFECTS.md"), md);
console.log(md);
