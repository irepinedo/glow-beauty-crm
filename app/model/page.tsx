import { sql } from "@/lib/db";
import { passCounts } from "@/lib/stats";
import { int } from "@/lib/format";

const TABLES = [
  ["source_online_orders", "one online order, exactly as exported", "raw · text only"],
  ["source_pos_tickets", "one till ticket from the Madrid store", "raw · text only"],
  ["source_loyalty_signups", "one loyalty card form", "raw · text only"],
  ["contact", "one human: customer or prospect", "contact_id minted here"],
  ["contact_identifier", "every email / phone / card a person has used", "matching keys, never the PK"],
  ["contact_source_link", "one source row → one contact, with the rule that decided", "the join is a decision"],
  ["contact_merge", "a dead id and the survivor it points to", "merge trail"],
  ["review_queue", "pairs the rule refused to merge", "for a human"],
  ["interaction", "one purchase or signup, dated", "derived from links"],
  ["consent_event", "one dated consent statement per channel", "history, latest wins"],
  ["product_catalog", "products and how long they last", "business layer"],
  ["segment", "a saved rule (criteria JSON), not a list", "re-run on open"],
] as const;

const RULE = [
  ["exact_duplicate", "0", "Identical to an earlier row of the same file", "Linked to the same person; never counted twice", "—"],
  ["email", "1", "Same normalised email (trim, lowercase, +tag removed)", "Merge automatically", "1.00"],
  ["shared_email_review", "1", "Same email, but a different first name and no phone in common", "REFUSED: new contact + review (family address)", "0.50"],
  ["phone_merge", "2", "Two contacts with different emails share a phone, and their first names agree", "Merge, keep the dead id pointing at the survivor, flag", "0.80"],
  ["phone", "3", "No usable email; the phone matches exactly one contact", "Merge automatically", "0.95"],
  ["loyalty_card", "4", "Till ticket scanned with a card issued on the loyalty form", "Merge automatically", "1.00"],
  ["name_city_review", "5", "Nothing in common except the same full name and city", "NOT merged: new contact + review queue", "0.50"],
  ["new_contact", "6", "Matched nothing", "A new person, counted", "—"],
] as const;

export default async function Model() {
  const [p, counts] = await Promise.all([
    passCounts(),
    Promise.all(TABLES.map(([t]) => sql`select count(*)::int n from ${sql(t)}`.then(r => r[0].n as number))),
  ]);
  const byMethod = Object.fromEntries(p.rows.map(r => [r.match_method, r.n]));

  return (
    <div className="space-y-8">
      <div>
        <h1 className="h1">Data model &amp; identity rule</h1>
        <p className="muted text-sm">What the business needs to remember, how it connects, and the rule that decides two rows are one person. Counts are live.</p>
      </div>

      <div className="card overflow-x-auto">
        <h2 className="h2">The shape</h2>
        <Diagram />
        <ul className="mt-4 list-disc space-y-1 pl-5 text-sm">
          <li>One <b>contact</b> has many interactions; one interaction belongs to exactly one contact.</li>
          <li>One contact has many source links; one source row resolves to <b>at most one</b> contact (unique on source + row).</li>
          <li>The three source tables never point at a contact directly. They are joined only through <b>contact_source_link</b>, because the join is a decision and decisions get recorded.</li>
          <li>A contact has many identifiers (one person, three emails); the same identifier can sit on two contacts only when the rule refused to merge them (the family email).</li>
          <li>When two contacts turn out to be one person, the loser keeps its row with <code>merged_into</code> → survivor. Old links keep <code>original_contact_id</code>, so the merge can be undone.</li>
          <li>Prospects and customers live in the same table; <code>lifecycle_stage</code> (derived) tells them apart.</li>
        </ul>
      </div>

      <div className="card overflow-x-auto p-0">
        <table className="tbl">
          <thead><tr><th>Table</th><th>One row is</th><th>Note</th><th className="num">Rows now</th></tr></thead>
          <tbody>{TABLES.map(([t, d, n], i) => <tr key={t}><td className="mono">{t}</td><td>{d}</td><td className="muted text-xs">{n}</td><td className="num">{int(counts[i])}</td></tr>)}</tbody>
        </table>
      </div>

      <div className="card overflow-x-auto">
        <h2 className="h2">The identity rule</h2>
        <p className="mb-3 text-sm">Passes run in order, strongest signal first. A row resolved by an earlier pass is never reconsidered. Every resolution writes a link row with its method and score: <b>no link row, no merge</b>.</p>
        <table className="tbl">
          <thead><tr><th>Pass</th><th>When</th><th>Then</th><th className="num">Score</th><th className="num">Rows</th></tr></thead>
          <tbody>
            {RULE.map(([m, pass, when, then, score]) => (
              <tr key={m} className={then.startsWith("REFUSED") || then.startsWith("NOT") ? "bg-amber-50" : ""}>
                <td className="whitespace-nowrap">{pass} · <code>{m}</code></td><td>{when}</td><td>{then}</td><td className="num">{score}</td><td className="num">{int(byMethod[m] ?? 0)}</td>
              </tr>
            ))}
            <tr><td>— · <code>unresolved</code></td><td>No usable email, phone or card (anonymous ticket, card never issued, order without contact data)</td><td>Left alone and counted</td><td></td><td className="num">{int(p.unresolved)}</td></tr>
            <tr className="font-semibold"><td colSpan={4}>Source rows</td><td className="num">{int(p.total)}</td></tr>
          </tbody>
        </table>
        <h3 className="mt-5 mb-1 font-semibold">What it refuses to merge, and why</h3>
        <ul className="list-disc space-y-1 pl-5 text-sm">
          <li><b>A shared email with two different first names and no phone in common.</b> A mother and daughter on one family address are two customers with two consents. Merging them would mix their purchases and send one the other’s reminders.</li>
          <li><b>Same name and city, nothing else.</b> “Carmen Herrera, Madrid” is not proof. Checked against the answer key, 8 of the 19 pairs in the review queue are different people: automatic fuzzy merging would have destroyed their data.</li>
          <li><b>A shared phone with different first names.</b> A household landline, not a person.</li>
          <li><b>A phone typed into the name field.</b> The normaliser rejects it as a name and does not “rescue” it as a phone: code that guesses is the biggest source of wrong numbers.</li>
        </ul>
        <h3 className="mt-5 mb-1 font-semibold">Normalisation (on the way in, never in place)</h3>
        <p className="text-sm">Email: trim, lowercase, strip “+tag”; dots are kept (Gmail-only rule, cannot be proven). Phone: strip spaces, dashes, brackets; +34 / 0034 / 34 → one form <code>+34XXXXXXXXX</code>. Name: lowercase, no accents, single spaces; anything with digits is not a name. Dates: dd/mm/yyyy and yyyy-mm-dd parsed to one type; 31/02 is rejected, never rolled over. Anything unparseable becomes null and is counted on the quality page.</p>
      </div>
    </div>
  );
}

function Box({ x, y, w = 170, title, sub, tone = "stone" }: { x: number; y: number; w?: number; title: string; sub: string; tone?: "stone" | "pink" | "amber" }) {
  const fill = tone === "pink" ? "#fdf2f8" : tone === "amber" ? "#fffbeb" : "#fafaf9";
  const stroke = tone === "pink" ? "#be185d" : tone === "amber" ? "#b45309" : "#a8a29e";
  return (
    <g>
      <rect x={x} y={y} width={w} height={46} rx={6} fill={fill} stroke={stroke} />
      <text x={x + w / 2} y={y + 20} textAnchor="middle" fontSize="13" fontWeight="600" fontFamily="ui-monospace, monospace">{title}</text>
      <text x={x + w / 2} y={y + 36} textAnchor="middle" fontSize="11" fill="#78716c">{sub}</text>
    </g>
  );
}
function Diagram() {
  const arrow = "url(#a)";
  return (
    <svg viewBox="0 0 900 300" className="w-full min-w-[700px]" role="img" aria-label="Data model diagram">
      <defs><marker id="a" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0L10,5L0,10z" fill="#78716c" /></marker></defs>
      <text x="10" y="18" fontSize="11" fill="#78716c">RAW SOURCES (untouched)</text>
      <Box x={4} y={30} w={182} title="source_online_orders" sub="order_id · email · phone" />
      <Box x={4} y={120} w={182} title="source_pos_tickets" sub="ticket_id · card · phone" />
      <Box x={4} y={210} w={182} title="source_loyalty_signups" sub="card · name · email · mobile" />
      <Box x={250} y={120} w={180} title="contact_source_link" sub="method · score · flagged" tone="amber" />
      {[53, 143, 233].map(y => <line key={y} x1={186} y1={y} x2={248} y2={143} stroke="#78716c" markerEnd={arrow} />)}
      <Box x={490} y={120} w={150} title="contact" sub="contact_id (PK, minted)" tone="pink" />
      <line x1={430} y1={143} x2={488} y2={143} stroke="#78716c" markerEnd={arrow} />
      <text x={445} y={136} fontSize="10" fill="#78716c">n:1</text>
      <text x={565} y={110} textAnchor="middle" fontSize="10" fill="#be185d">dead ids: merged_into → survivor</text>
      <Box x={700} y={20} w={180} title="interaction" sub="dated · amount · channel" />
      <Box x={700} y={80} w={180} title="consent_event" sub="channel · granted · date" />
      <Box x={700} y={160} w={180} title="contact_identifier" sub="email / phone / card" />
      <Box x={700} y={230} w={180} title="contact_merge · review" sub="dead ids · refused pairs" tone="amber" />
      {[43, 103, 183, 253].map(y => <line key={y} x1={698} y1={y} x2={642} y2={143} stroke="#78716c" markerEnd={arrow} />)}
      <Box x={490} y={230} w={150} title="segment" sub="criteria jsonb (a rule)" />
      <line x1={565} y1={228} x2={565} y2={168} stroke="#78716c" strokeDasharray="4 3" markerEnd={arrow} />
      <Box x={250} y={230} w={180} title="product_catalog" sub="sku · replenish_days" />
      
    </svg>
  );
}
