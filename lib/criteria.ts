// The only criteria a segment can carry. Anything else sent by the browser is dropped.
// Note what is NOT here: there is no "include contacts without consent" option.
export type Criteria = {
  channel: "email" | "sms";
  lifecycle?: string[];
  min_days_since_purchase?: number;
  max_days_since_purchase?: number;
  min_purchases?: number;
  max_purchases?: number;
  min_spend?: number;
  min_value_decile?: number;
  bought_category?: string;
  never_bought_category?: string;
  channel_preference?: string;
  acquisition_source?: string;
  skin_type?: string;
  replenishment_due?: boolean;
  consent_older_than_days?: number;
};

export const LIFECYCLE = ["prospect", "new_customer", "repeat", "lapsed"];
export const CATEGORIES = ["skincare", "makeup", "fragrance", "haircare", "bodycare"];
export const CHANNEL_PREF = ["online", "store", "omnichannel"];
export const SOURCES = ["online_orders", "pos_tickets", "loyalty_signups"];
export const SKIN = ["seca", "grasa", "mixta", "normal", "sensible"];

const num = (v: unknown, min = 0, max = 100000) => {
  if (v === "" || v == null) return undefined;
  const n = Number(v);
  return Number.isFinite(n) && n >= min && n <= max ? Math.round(n) : undefined;
};
const oneOf = (v: unknown, xs: string[]) => (typeof v === "string" && xs.includes(v) ? v : undefined);

export function sanitize(input: unknown): Criteria {
  const i = (input ?? {}) as Record<string, unknown>;
  const c: Criteria = { channel: i.channel === "sms" ? "sms" : "email" };
  if (Array.isArray(i.lifecycle)) { const l = i.lifecycle.filter(x => LIFECYCLE.includes(x as string)) as string[]; if (l.length) c.lifecycle = l; }
  const set = <K extends keyof Criteria>(k: K, v: Criteria[K] | undefined) => { if (v !== undefined) c[k] = v; };
  set("min_days_since_purchase", num(i.min_days_since_purchase));
  set("max_days_since_purchase", num(i.max_days_since_purchase));
  set("min_purchases", num(i.min_purchases));
  set("max_purchases", num(i.max_purchases));
  set("min_spend", num(i.min_spend));
  set("min_value_decile", num(i.min_value_decile, 1, 10));
  set("bought_category", oneOf(i.bought_category, CATEGORIES));
  set("never_bought_category", oneOf(i.never_bought_category, CATEGORIES));
  set("channel_preference", oneOf(i.channel_preference, CHANNEL_PREF));
  set("acquisition_source", oneOf(i.acquisition_source, SOURCES));
  set("skin_type", oneOf(i.skin_type, SKIN));
  if (i.replenishment_due === true) c.replenishment_due = true;
  set("consent_older_than_days", num(i.consent_older_than_days));
  return c;
}

/** Human-readable version of a rule, for lists and for the video. */
export function describe(c: Criteria): string {
  const p: string[] = [`has ${c.channel} consent and a usable ${c.channel === "sms" ? "phone" : "email"}`];
  if (c.lifecycle?.length) p.push(`stage is ${c.lifecycle.join(" or ")}`);
  if (c.min_days_since_purchase != null) p.push(`last purchase ≥ ${c.min_days_since_purchase} days ago`);
  if (c.max_days_since_purchase != null) p.push(`last purchase ≤ ${c.max_days_since_purchase} days ago`);
  if (c.min_purchases != null) p.push(`≥ ${c.min_purchases} purchases`);
  if (c.max_purchases != null) p.push(`≤ ${c.max_purchases} purchases`);
  if (c.min_spend != null) p.push(`spent ≥ €${c.min_spend}`);
  if (c.min_value_decile != null) p.push(`value decile ≥ ${c.min_value_decile}`);
  if (c.bought_category) p.push(`bought ${c.bought_category}`);
  if (c.never_bought_category) p.push(`never bought ${c.never_bought_category}`);
  if (c.channel_preference) p.push(`buys ${c.channel_preference}`);
  if (c.acquisition_source) p.push(`first seen in ${c.acquisition_source}`);
  if (c.skin_type) p.push(`skin type ${c.skin_type}`);
  if (c.replenishment_due) p.push(`a replenishable product runs out between 21 days ago and 7 days from now`);
  if (c.consent_older_than_days != null) p.push(`consent stated more than ${c.consent_older_than_days} days ago`);
  return p.join(" · ");
}
