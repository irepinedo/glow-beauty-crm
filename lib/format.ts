export const eur = (v: unknown) =>
  v == null ? "—" : new Intl.NumberFormat("es-ES", { style: "currency", currency: "EUR" }).format(Number(v));
export const int = (v: unknown) => (v == null ? "—" : new Intl.NumberFormat("en-GB").format(Number(v)));
export const pct = (n: number, d: number) => (d === 0 ? "—" : `${((100 * n) / d).toFixed(1)}%`);
export const date = (v: unknown) =>
  v == null ? "—" : new Date(v as string).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
export const fullName = (c: { first_name?: string | null; last_name?: string | null }) =>
  [c.first_name, c.last_name].filter(Boolean).join(" ") || "(no name)";

export const STAGE_STYLE: Record<string, string> = {
  prospect: "bg-sky-50 text-sky-800 ring-sky-200",
  new_customer: "bg-emerald-50 text-emerald-800 ring-emerald-200",
  repeat: "bg-violet-50 text-violet-800 ring-violet-200",
  lapsed: "bg-amber-50 text-amber-800 ring-amber-200",
};
export const METHOD_LABEL: Record<string, string> = {
  exact_duplicate: "0 · exact duplicate",
  email: "1 · email",
  shared_email_review: "1 · shared email, refused",
  phone_merge: "2 · phone merge (flagged)",
  phone: "3 · phone",
  loyalty_card: "4 · loyalty card",
  name_city_review: "5 · name + city, review",
  new_contact: "6 · new contact",
};
