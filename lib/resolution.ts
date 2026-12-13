// Identity resolution: decides which source rows are the same person.
// Pure logic, no database. scripts/resolve.ts loads the state, calls resolve(),
// and writes the result in one transaction.
//
// THE RULE (also shown inside the app at /model):
//   Pass 0  exact_duplicate     identical to an earlier row of the same file → same person, never counted twice
//   Pass 1  email               same normalised email → same person (auto, 1.00)
//                               …unless the first name differs AND no phone is shared → refused, new contact + review
//   Pass 2  phone_merge         two contacts with different emails share a phone and their first names agree
//                               → merged (medium, 0.80, flagged). The losing id is kept, pointing at the survivor
//   Pass 3  phone               no usable email, phone matches exactly one contact (auto, 0.95)
//   Pass 4  loyalty_card        till ticket whose card was issued on the loyalty form (auto, 1.00)
//   Pass 5  name_city_review    nothing matched, but same full name + city as a contact → NOT merged:
//                               new contact + review queue (0.50)
//   Pass 6  new_contact         nothing matched → a new person
//   left    unresolved          no usable key at all (anonymous ticket, unknown card, order without email or phone)

export type SourceName = "online_orders" | "pos_tickets" | "loyalty_signups";

export type SourceRow = {
  source: SourceName;
  rawId: number;
  recordId: string;
  dupKey: string;             // every raw business column joined: identical rows have identical keys
  email: string | null;
  phone: string | null;
  card: string | null;
  firstName: string | null;   // display, as typed
  lastName: string | null;
  nameNorm: string | null;    // full name, comparison form
  firstKey: string | null;    // first token of nameNorm
  city: string | null;
  cityNorm: string | null;
  skin: string | null;
  occurredAt: string | null;
};

export type Contact = {
  id: number;
  email: string | null;
  phone: string | null;
  firstName: string | null;
  lastName: string | null;
  nameNorm: string | null;
  city: string | null;
  cityNorm: string | null;
  skin: string | null;
  createdBy: string;
  mergedInto: number | null;
  nameFromOrders: boolean;
  isNew?: boolean;
  dirty?: boolean;
};

export type Identifier = { contactId: number; kind: "email" | "phone" | "loyalty_card"; value: string; source: string };

export type Link = {
  contactId: number; source: SourceName; rawId: number; method: string; pass: number;
  score: number; flagged: boolean; originalContactId: number | null; isNew?: boolean; dirty?: boolean;
};

export type State = {
  contacts: Map<number, Contact>;
  identifiers: Identifier[];
  links: Link[];
};

export type Plan = {
  newIdentifiers: Identifier[];
  merges: { loser: number; survivor: number; rule: string; evidence: string }[];
  reviews: { contactId: number; candidateId: number; reason: string; evidence: string }[];
  counts: Record<string, number>;
  unresolved: { source: SourceName; rawId: number; reason: string }[];
};

export const PASSES = [
  { pass: 0, method: "exact_duplicate", score: 1.0, label: "Exact duplicate of an earlier row" },
  { pass: 1, method: "email", score: 1.0, label: "Same normalised email" },
  { pass: 1, method: "shared_email_review", score: 0.5, label: "Same email, different first name, no phone in common → refused" },
  { pass: 2, method: "phone_merge", score: 0.8, label: "Different emails, same phone, same first name → merged & flagged" },
  { pass: 3, method: "phone", score: 0.95, label: "No email; phone matches exactly one contact" },
  { pass: 4, method: "loyalty_card", score: 1.0, label: "Till ticket with an issued loyalty card" },
  { pass: 5, method: "name_city_review", score: 0.5, label: "Same full name + city only → new contact, queued for review" },
  { pass: 6, method: "new_contact", score: 1.0, label: "Matched nothing → new person" },
] as const;
const P = Object.fromEntries(PASSES.map(p => [p.method, p])) as Record<string, (typeof PASSES)[number]>;

export function resolve(rows: SourceRow[], state: State): Plan {
  const { contacts, identifiers, links } = state;
  const plan: Plan = { newIdentifiers: [], merges: [], reviews: [], counts: {}, unresolved: [] };
  const count = (m: string) => { plan.counts[m] = (plan.counts[m] ?? 0) + 1; };
  let nextId = Math.max(0, ...contacts.keys()) + 1;

  // follow merged_into to the live survivor
  const live = (id: number): number => { let c = contacts.get(id)!; while (c.mergedInto) c = contacts.get(c.mergedInto)!; return c.id; };

  // indexes: matching key → contact ids (may contain dead ids; always pass through live())
  const idx = { email: new Map<string, Set<number>>(), phone: new Map<string, Set<number>>(), loyalty_card: new Map<string, Set<number>>() };
  const firstKeys = new Map<number, Set<string>>();
  const addFirstKey = (id: number, k: string | null) => { if (!k) return; if (!firstKeys.has(id)) firstKeys.set(id, new Set()); firstKeys.get(id)!.add(k); };
  const addIdent = (i: Identifier, isNew: boolean) => {
    const m = idx[i.kind];
    if (!m.has(i.value)) m.set(i.value, new Set());
    if (m.get(i.value)!.has(i.contactId)) return;
    m.get(i.value)!.add(i.contactId);
    if (isNew) plan.newIdentifiers.push(i);
  };
  identifiers.forEach(i => addIdent(i, false));
  for (const c of contacts.values()) addFirstKey(c.id, c.nameNorm?.split(" ")[0] ?? null);
  const liveSet = (m: Map<string, Set<number>>, v: string | null) =>
    v ? [...new Set([...(m.get(v) ?? [])].map(live))].sort((a, b) => a - b) : [];
  const phonesOf = (id: number) => {
    const out = new Set<string>();
    for (const [v, ids] of idx.phone) for (const x of ids) if (live(x) === id) out.add(v);
    return out;
  };

  const linked = new Map<string, Link>();
  for (const l of links) linked.set(`${l.source}:${l.rawId}`, l);
  const key = (r: { source: string; rawId: number }) => `${r.source}:${r.rawId}`;

  // the rule's two guards, in one place
  const firstNameConflict = (id: number, r: SourceRow) => {
    const ks = firstKeys.get(live(id));
    return !!(r.firstKey && ks && ks.size && !ks.has(r.firstKey));
  };
  const sharesPhone = (id: number, r: SourceRow) => !!r.phone && phonesOf(live(id)).has(r.phone);

  function createContact(r: SourceRow, createdBy: string, withEmail = true): Contact {
    const c: Contact = {
      id: nextId++, email: withEmail ? r.email : null, phone: r.phone, firstName: r.firstName, lastName: r.lastName,
      nameNorm: r.nameNorm, city: r.city, cityNorm: r.cityNorm, skin: r.skin, createdBy, mergedInto: null,
      nameFromOrders: r.source === "online_orders" && !!r.firstName, isNew: true,
    };
    contacts.set(c.id, c);
    addFirstKey(c.id, r.firstKey);
    return c;
  }
  function attach(r: SourceRow, contactId: number, method: string) {
    const id = live(contactId);
    const c = contacts.get(id)!;
    const p = P[method];
    const l: Link = { contactId: id, source: r.source, rawId: r.rawId, method, pass: p.pass, score: p.score,
      flagged: method.endsWith("review"), originalContactId: null, isNew: true };
    links.push(l); linked.set(key(r), l); count(method);
    // the row teaches the contact its keys
    if (r.email && method !== "shared_email_review_other") addIdent({ contactId: id, kind: "email", value: r.email, source: r.source }, true);
    if (r.phone) addIdent({ contactId: id, kind: "phone", value: r.phone, source: r.source }, true);
    if (r.card && r.source === "loyalty_signups") addIdent({ contactId: id, kind: "loyalty_card", value: r.card, source: r.source }, true);
    addFirstKey(id, r.firstKey);
    // fill gaps; a name typed by the customer online beats one typed by staff on paper
    const before = JSON.stringify(c);
    if (!c.email && r.email && method !== "shared_email_review") {
      const holders = liveSet(idx.email, r.email).filter(x => x !== id);
      if (!holders.some(h => contacts.get(h)!.email === r.email)) c.email = r.email;
    }
    if (!c.phone && r.phone) c.phone = r.phone;
    if (r.firstName && (!c.firstName || (!c.nameFromOrders && r.source === "online_orders"))) {
      c.firstName = r.firstName; c.lastName = r.lastName; c.nameNorm = r.nameNorm;
      c.nameFromOrders = r.source === "online_orders";
    }
    if (!c.city && r.city) { c.city = r.city; c.cityNorm = r.cityNorm; }
    if (!c.skin && r.skin) c.skin = r.skin;
    if (!c.isNew && JSON.stringify(c) !== before) c.dirty = true;
  }

  const byTime = (a: SourceRow, b: SourceRow) =>
    (a.occurredAt ?? "9999").localeCompare(b.occurredAt ?? "9999") || a.source.localeCompare(b.source) || a.rawId - b.rawId;
  const todo = rows.filter(r => !linked.has(key(r))).sort(byTime);
  const open = () => todo.filter(r => !linked.has(key(r)) && !dupOf.has(key(r)));

  // ── Pass 0: exact duplicates are set aside, linked at the end to their original
  const firstSeen = new Map<string, SourceRow>();
  for (const r of [...rows].sort((a, b) => a.rawId - b.rawId)) if (!firstSeen.has(`${r.source}|${r.dupKey}`)) firstSeen.set(`${r.source}|${r.dupKey}`, r);
  const dupOf = new Map<string, SourceRow>();
  for (const r of todo) { const o = firstSeen.get(`${r.source}|${r.dupKey}`)!; if (o.rawId !== r.rawId) dupOf.set(key(r), o); }

  // ── Pass 1: email
  for (const r of open().filter(r => r.email)) {
    const cands = liveSet(idx.email, r.email);
    if (cands.length === 0) { attach(r, createContact(r, "email").id, "email"); continue; }
    const ok = cands.find(id => !firstNameConflict(id, r) || sharesPhone(id, r));
    if (ok !== undefined) { attach(r, ok, "email"); continue; }
    // two people behind one address (the family email): refuse, keep them apart, ask a human
    const c = createContact(r, "shared_email_review", false);
    attach(r, c.id, "shared_email_review");
    plan.reviews.push({ contactId: c.id, candidateId: cands[0], reason: "shared_email_name_conflict",
      evidence: `email ${r.email}; first name "${r.firstKey}" vs "${[...(firstKeys.get(cands[0]) ?? [])].join("/")}"; no phone in common` });
  }

  // ── Pass 2: contacts that share a phone → merge if first names agree
  let changed = true;
  while (changed) {
    changed = false;
    for (const [phone] of idx.phone) {
      const ids = liveSet(idx.phone, phone);
      if (ids.length < 2) continue;
      const survivor = ids[0];
      for (const loser of ids.slice(1)) {
        const ks = firstKeys.get(survivor), kl = firstKeys.get(loser);
        const agree = !ks?.size || !kl?.size || [...kl].some(k => ks.has(k));
        if (!agree) {
          if (!plan.reviews.some(v => v.contactId === loser && v.candidateId === survivor))
            plan.reviews.push({ contactId: loser, candidateId: survivor, reason: "shared_phone_name_conflict", evidence: `phone ${phone}; different first names` });
          continue;
        }
        merge(loser, survivor, `phone ${phone}`);
        changed = true;
      }
      if (changed) break;
    }
  }
  function merge(loser: number, survivor: number, evidence: string) {
    const L = contacts.get(loser)!, S = contacts.get(survivor)!;
    L.mergedInto = survivor; L.dirty = true;
    plan.merges.push({ loser, survivor, rule: "phone_merge", evidence });
    for (const kind of ["email", "phone", "loyalty_card"] as const)
      for (const [v, ids] of idx[kind]) if (ids.has(loser)) addIdent({ contactId: survivor, kind, value: v, source: "merge" }, true);
    for (const k of firstKeys.get(loser) ?? []) addFirstKey(survivor, k);
    if (!S.email && L.email) S.email = L.email;
    if (!S.phone && L.phone) S.phone = L.phone;
    if (!S.firstName && L.firstName) { S.firstName = L.firstName; S.lastName = L.lastName; S.nameNorm = L.nameNorm; }
    if (!S.city && L.city) { S.city = L.city; S.cityNorm = L.cityNorm; }
    if (!S.skin && L.skin) S.skin = L.skin;
    if (!S.isNew) S.dirty = true;
    for (const l of links) if (l.contactId === loser) {
      if (!l.originalContactId) l.originalContactId = loser;
      if (plan.counts[l.method] && l.isNew) plan.counts[l.method]--;
      l.contactId = survivor; l.method = "phone_merge"; l.pass = 2; l.score = 0.8; l.flagged = true; l.dirty = true;
      if (l.isNew) count("phone_merge");
    }
  }

  // ── Pass 3: phone, for rows without a usable email (tickets with a card wait for pass 4)
  for (const r of open().filter(r => r.phone && !(r.source === "pos_tickets" && r.card))) {
    const cands = liveSet(idx.phone, r.phone).filter(id => !firstNameConflict(id, r));
    if (cands.length === 1) attach(r, cands[0], "phone");
  }

  // ── Pass 4: loyalty card on a till ticket
  const cardSweep = () => {
    for (const r of open().filter(r => r.source === "pos_tickets" && r.card)) {
      const cands = liveSet(idx.loyalty_card, r.card);
      if (cands.length === 1) attach(r, cands[0], "loyalty_card");
    }
  };
  cardSweep();

  // ── Passes 5 and 6 run together, oldest row first, so that a person created a
  // minute ago by pass 6 is already a candidate for the next row's pass 5 check.
  //  5: same full name + city, nothing else in common → never merged: new contact + review
  //  6: nothing matched → a new person. A loyalty form always makes a person (it carries
  //     a card); other rows need at least a phone or an email to become one.
  const liveContacts = () => [...contacts.values()].filter(c => !c.mergedInto);
  for (const r of open()) {
    if (r.source === "pos_tickets" && r.card) continue;  // a card ticket belongs to the card, or to nobody
    if (r.source !== "loyalty_signups" && !r.email && !r.phone) continue;
    const existing = r.phone ? liveSet(idx.phone, r.phone).filter(id => !firstNameConflict(id, r)) : [];
    if (existing.length === 1) { attach(r, existing[0], "new_contact"); continue; } // same phone as a person created earlier in this pass
    const twin = r.source === "loyalty_signups" && r.nameNorm && r.cityNorm
      ? liveContacts().find(c => c.nameNorm === r.nameNorm && c.cityNorm === r.cityNorm) : undefined;
    if (twin) {
      const c = createContact(r, "name_city_review");
      attach(r, c.id, "name_city_review");
      plan.reviews.push({ contactId: c.id, candidateId: twin.id, reason: "same_name_and_city",
        evidence: `"${r.nameNorm}", ${r.cityNorm}; no email, phone or card in common` });
      continue;
    }
    attach(r, createContact(r, "new_contact").id, "new_contact");
  }
  cardSweep();

  // ── Pass 0 (end): exact duplicates follow their original
  for (const r of todo.filter(r => dupOf.has(key(r)))) {
    const o = linked.get(key(dupOf.get(key(r))!));
    if (o) attach(r, o.contactId, "exact_duplicate");
  }

  // ── what is left, and why
  for (const r of todo.filter(r => !linked.has(key(r)))) {
    const reason = dupOf.has(key(r)) ? "duplicate of an unresolved row"
      : r.source === "pos_tickets" && r.card ? "loyalty card never issued"
      : r.source === "pos_tickets" && !r.phone ? "anonymous ticket (no card, no phone)"
      : "no usable email, phone or card";
    plan.unresolved.push({ source: r.source, rawId: r.rawId, reason });
    plan.counts["unresolved"] = (plan.counts["unresolved"] ?? 0) + 1;
  }
  return plan;
}
