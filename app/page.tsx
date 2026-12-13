import Link from "next/link";
import { Stat } from "./components";
import { anonymousRevenue, headline, passCounts, qualitySix, recordsAsSystemsSeeThem } from "@/lib/stats";
import { eur, int, pct, METHOD_LABEL } from "@/lib/format";

export default async function Home() {
  const [h, p, q, sys, rev] = await Promise.all([headline(), passCounts(), qualitySix(), recordsAsSystemsSeeThem(), anonymousRevenue()]);
  return (
    <div className="space-y-8">
      <section className="max-w-3xl space-y-3">
        <h1 className="h1">One customer, one record</h1>
        <p className="text-stone-700">
          <strong>Glow Beauty</strong> is a small cosmetics retailer with a physical store in Madrid and an online shop. It
          collects customer information through three channels that do not talk to each other: online orders, the till in
          the store, and loyalty cards filled in on paper. Today nobody can tell that the woman who buys serum online every
          six weeks is the same person who scans a loyalty card in the shop, so returning customers go unrecognised, buying
          habits are invisible, and campaigns go to the wrong people or to people who never agreed to receive them. This CRM
          unifies the three sources under one identifier minted here, records which consent covers which channel, and turns
          that into audiences the shop can act on: replenishment reminders, reactivation, a second-purchase journey.
          Without it, Glow Beauty keeps losing loyal customers it cannot see, misses the easiest sales in cosmetics (the
          refill), and sends irrelevant or non-consented messages.
        </p>
      </section>

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Customer records in the three systems" value={int(sys.total)}
          sub={`${int(sys.orders)} online emails · ${int(sys.cards)} loyalty cards · ${int(sys.tillPhones)} till phones`} />
        <Stat label="Real people after resolution" value={int(h.live)}
          sub={`${(sys.total / h.live).toFixed(2)} records per person · ${int(h.dead)} identities merged`} />
        <Stat label="Reachable by email, with consent" value={int(q.reachable_email)}
          sub={`${pct(q.reachable_email, q.total)} of people · ${int(q.reachable_sms)} by SMS`} />
        <Stat label="Open review pairs" value={int(h.reviewsOpen)} sub="refused to merge automatically" />
      </section>

      <section className="card">
        <h2 className="h2">The sentence the whole delivery rests on</h2>
        <p className="text-stone-700">
          Of <strong>{int(p.total)}</strong> source rows,{" "}
          {p.rows.map((r, i) => (
            <span key={r.match_method}>
              {i > 0 && ", "}
              <strong>{int(r.n)}</strong> {METHOD_LABEL[r.match_method]?.replace(/^\d · /, "") ?? r.match_method}
            </span>
          ))}
          , and <strong>{int(p.unresolved)}</strong> left unresolved ({pct(p.unresolved, p.total)}), mostly anonymous till tickets.
        </p>
        <p className="mt-3 text-sm muted">
          Identified revenue {eur(rev.identified)} · revenue on tickets we cannot attach to anyone {eur(rev.anonymous)}{" "}
          ({pct(rev.anonymous, rev.identified + rev.anonymous)} of the total). That gap is the business case for asking for a card or a phone at the till.
        </p>
        <div className="mt-4 flex flex-wrap gap-4 text-sm">
          <Link className="link" href="/contacts">Browse contacts</Link>
          <Link className="link" href="/model">How the rule decides</Link>
          <Link className="link" href="/quality">Data quality panel</Link>
          <Link className="link" href="/segments">Build a segment</Link>
        </div>
      </section>
    </div>
  );
}
