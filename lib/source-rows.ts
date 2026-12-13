// Reads the three raw source tables and turns every row into one comparable shape.
// Nothing is written back: the raw value stays in the source table.
import type postgres from "postgres";
import { firstNameKey, normCard, normCity, normDate, normEmail, normName, normPhone } from "./normalise";
import type { SourceRow } from "./resolution";

type Sql = postgres.Sql | postgres.TransactionSql;

export async function loadSourceRows(sql: Sql): Promise<SourceRow[]> {
  const out: SourceRow[] = [];

  for (const r of await sql`select * from source_online_orders order by raw_id`) {
    const full = [r.first_name, r.last_name].filter(Boolean).join(" ");
    out.push({
      source: "online_orders", rawId: Number(r.raw_id), recordId: r.order_id,
      dupKey: [r.order_id, r.customer_email, r.first_name, r.last_name, r.phone, r.city, r.ordered_at, r.sku, r.amount_eur, r.email_marketing].join("|"),
      email: normEmail(r.customer_email), phone: normPhone(r.phone), card: null,
      firstName: r.first_name?.trim() || null, lastName: r.last_name?.trim() || null,
      nameNorm: normName(full), firstKey: firstNameKey(r.first_name),
      city: r.city?.trim() || null, cityNorm: normCity(r.city), skin: null, occurredAt: normDate(r.ordered_at),
    });
  }

  for (const r of await sql`select * from source_pos_tickets order by raw_id`) {
    out.push({
      source: "pos_tickets", rawId: Number(r.raw_id), recordId: r.ticket_id,
      dupKey: [r.ticket_id, r.sold_at, r.store, r.loyalty_card, r.customer_phone, r.sku, r.amount_eur].join("|"),
      email: null, phone: normPhone(r.customer_phone), card: normCard(r.loyalty_card),
      firstName: null, lastName: null, nameNorm: null, firstKey: null,
      city: null, cityNorm: null, skin: null, occurredAt: normDate(r.sold_at),
    });
  }

  for (const r of await sql`select * from source_loyalty_signups order by raw_id`) {
    const nameNorm = normName(r.full_name);
    // display name: only when it is a name (a phone typed in the name field is not)
    const parts = nameNorm ? (r.full_name as string).trim().replace(/\s+/g, " ").split(" ") : [];
    out.push({
      source: "loyalty_signups", rawId: Number(r.raw_id), recordId: r.card_number,
      dupKey: [r.card_number, r.full_name, r.email, r.mobile, r.city, r.skin_type, r.signed_up_on, r.consent_email, r.consent_sms].join("|"),
      email: normEmail(r.email), phone: normPhone(r.mobile), card: normCard(r.card_number),
      firstName: parts[0] ?? null, lastName: parts.slice(1).join(" ") || null,
      nameNorm, firstKey: nameNorm ? nameNorm.split(" ")[0] : null,
      city: r.city?.trim() || null, cityNorm: normCity(r.city), skin: r.skin_type?.trim().toLowerCase() || null,
      occurredAt: normDate(r.signed_up_on),
    });
  }
  return out;
}
