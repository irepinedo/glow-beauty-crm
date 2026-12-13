import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { resolve, type SourceRow, type State } from "./resolution";

let n = 0;
const row = (p: Partial<SourceRow>): SourceRow => ({
  source: "online_orders", rawId: ++n, recordId: `R${n}`, dupKey: `k${n}`, email: null, phone: null, card: null,
  firstName: null, lastName: null, nameNorm: null, firstKey: null, city: null, cityNorm: null, skin: null,
  occurredAt: `2025-01-${String(n).padStart(2, "0")}T10:00:00`, ...p,
});
const empty = (): State => ({ contacts: new Map(), identifiers: [], links: [] });
const contactOf = (s: State, r: SourceRow) => s.links.find(l => l.source === r.source && l.rawId === r.rawId)?.contactId;

describe("identity rule", () => {
  it("pass 1: same email is one person", () => {
    const s = empty();
    const a = row({ email: "ana@mail.test", firstKey: "ana" }), b = row({ email: "ana@mail.test", firstKey: "ana" });
    resolve([a, b], s);
    assert.equal(contactOf(s, a), contactOf(s, b));
  });
  it("pass 1 guard: shared email, different first name, no phone in common → refused and queued", () => {
    const s = empty();
    const mum = row({ email: "fam@mail.test", firstKey: "teresa", phone: "+34600000001" });
    const kid = row({ source: "loyalty_signups", email: "fam@mail.test", firstKey: "olga", phone: "+34600000002", card: "GB000001" });
    const plan = resolve([mum, kid], s);
    assert.notEqual(contactOf(s, mum), contactOf(s, kid));
    assert.equal(plan.reviews[0].reason, "shared_email_name_conflict");
  });
  it("pass 2: two emails, same phone, same first name → merged, dead id kept", () => {
    const s = empty();
    const a = row({ email: "olga93@mail.test", firstKey: "olga", phone: "+34655166767" });
    const b = row({ source: "loyalty_signups", email: "olga79@mail.test", firstKey: "olga", phone: "+34655166767", card: "GB000002" });
    const plan = resolve([a, b], s);
    assert.equal(contactOf(s, a), contactOf(s, b));
    assert.equal(plan.merges.length, 1);
    assert.equal(s.contacts.get(plan.merges[0].loser)!.mergedInto, plan.merges[0].survivor);
  });
  it("pass 5: same name and city only → never merged", () => {
    const s = empty();
    const a = row({ source: "loyalty_signups", nameNorm: "carmen herrera", firstKey: "carmen", cityNorm: "madrid", card: "GB000003", phone: "+34611111111" });
    const b = row({ source: "loyalty_signups", nameNorm: "carmen herrera", firstKey: "carmen", cityNorm: "madrid", card: "GB000004", phone: "+34622222222" });
    const plan = resolve([a, b], s);
    assert.notEqual(contactOf(s, a), contactOf(s, b));
    assert.equal(plan.reviews[0].reason, "same_name_and_city");
  });
  it("anonymous ticket stays unresolved; running twice changes nothing", () => {
    const s = empty();
    const t = row({ source: "pos_tickets" });
    const c = row({ source: "pos_tickets", card: "GB999999" });
    const p1 = resolve([t, c], s);
    assert.equal(p1.unresolved.length, 2);
    const before = s.links.length;
    resolve([t, c], s);
    assert.equal(s.links.length, before);
  });
});
