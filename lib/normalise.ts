// Normalisation: raw value in, clean comparable value out.
// Rules for every function in this file:
//   - pure (no I/O, no state)
//   - never guesses: if a value cannot be parsed with certainty, return null
//   - never writes back to the source; the raw value stays in the source table

/** Email: trim, lowercase, strip a "+tag" sub-address. Dots are NOT stripped
 *  (that rule is Gmail-only and none of our sources can prove the provider). */
export function normEmail(raw: string | null | undefined): string | null {
  if (raw == null) return null;
  const v = raw.trim().toLowerCase();
  if (v === "") return null;
  // exactly one @, something before, a dot and a 2+ letter TLD after
  const m = /^([^@\s]+)@([^@\s]+\.[a-z]{2,})$/.exec(v);
  if (!m) return null;
  const local = m[1].split("+")[0];
  if (local === "") return null;
  return `${local}@${m[2]}`;
}

/** Spanish phone: strip spaces, dashes, dots, brackets; accept +34 / 0034 / 34
 *  prefixes; result is always "+34" + 9 digits starting 6,7,8 or 9.
 *  Anything else (too short, foreign, letters) returns null. */
export function normPhone(raw: string | null | undefined): string | null {
  if (raw == null) return null;
  const v = raw.trim();
  if (v === "") return null;
  if (/[a-z]/i.test(v)) return null;
  let d = v.replace(/[\s\-.()/]/g, "");
  if (d.startsWith("+34")) d = d.slice(3);
  else if (d.startsWith("0034")) d = d.slice(4);
  else if (d.length === 11 && d.startsWith("34")) d = d.slice(2);
  if (!/^[6789]\d{8}$/.test(d)) return null;
  return `+34${d}`;
}

/** Name for comparison only: trim, collapse spaces, lowercase, strip accents.
 *  A value containing digits is not a name (phone typed into the name field)
 *  and returns null. The original is kept for display. */
export function normName(raw: string | null | undefined): string | null {
  if (raw == null) return null;
  const v = raw.trim().replace(/\s+/g, " ");
  if (v === "") return null;
  if (/\d/.test(v)) return null;
  return v
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();
}

/** First token of a normalised name, used to detect two different people
 *  behind one shared identifier. */
export function firstNameKey(raw: string | null | undefined): string | null {
  const n = normName(raw);
  if (!n) return null;
  return n.split(" ")[0] || null;
}

/** Dates arrive as dd/mm/yyyy [HH:MM] (till, loyalty form) or
 *  yyyy-mm-dd[THH:MM[:SS]] (online shop). Returns an ISO string in UTC-less
 *  local form "yyyy-mm-ddTHH:MM:00", or null if the date does not exist. */
export function normDate(raw: string | null | undefined): string | null {
  if (raw == null) return null;
  const v = raw.trim();
  if (v === "") return null;
  let y: number, mo: number, d: number, h = 0, mi = 0;
  let m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2}))?$/.exec(v);
  if (m) {
    d = +m[1]; mo = +m[2]; y = +m[3];
    if (m[4] !== undefined) { h = +m[4]; mi = +m[5]; }
  } else {
    m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::\d{2})?)?$/.exec(v);
    if (!m) return null;
    y = +m[1]; mo = +m[2]; d = +m[3];
    if (m[4] !== undefined) { h = +m[4]; mi = +m[5]; }
  }
  if (mo < 1 || mo > 12 || d < 1 || h > 23 || mi > 59) return null;
  const dt = new Date(Date.UTC(y, mo - 1, d, h, mi));
  // reject 31/02 etc.: Date would silently roll over, we refuse instead
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  const p = (n: number) => String(n).padStart(2, "0");
  return `${y}-${p(mo)}-${p(d)}T${p(h)}:${p(mi)}:00`;
}

/** Money: "24.95", "24,95", "24,95 €". Thousands separators are not used in
 *  these sources, so a value with both "," and "." is ambiguous → null. */
export function normAmount(raw: string | null | undefined): number | null {
  if (raw == null) return null;
  let v = raw.trim().replace(/\s*€$/, "");
  if (v === "") return null;
  if (v.includes(",") && v.includes(".")) return null;
  v = v.replace(",", ".");
  if (!/^-?\d+(\.\d{1,2})?$/.test(v)) return null;
  return Math.round(parseFloat(v) * 100) / 100;
}

/** Loyalty card: "GB" + 6 digits. Lowercase and spaces are tolerated, any
 *  other shape (missing digit, extra digit) is a typo and returns null. */
export function normCard(raw: string | null | undefined): string | null {
  if (raw == null) return null;
  const v = raw.trim().toUpperCase().replace(/\s/g, "");
  if (v === "") return null;
  return /^GB\d{6}$/.test(v) ? v : null;
}

/** Yes/no flags from different forms: "S"/"N" (paper form), "opt_in"/"opt_out"
 *  (online checkout). Empty means "not asked" and returns null, never false. */
export function normConsent(raw: string | null | undefined): boolean | null {
  if (raw == null) return null;
  const v = raw.trim().toLowerCase();
  if (["s", "si", "sí", "y", "yes", "opt_in", "true", "1"].includes(v)) return true;
  if (["n", "no", "opt_out", "false", "0"].includes(v)) return false;
  return null;
}

/** City for comparison: same rules as a name. */
export function normCity(raw: string | null | undefined): string | null {
  return normName(raw);
}
