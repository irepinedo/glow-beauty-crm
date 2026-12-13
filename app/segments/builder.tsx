"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

type C = Record<string, unknown> & { channel: "email" | "sms" };
type Preview = { count: number; total: number; sample: { contact_id: number; first_name: string | null; last_name: string | null; lifecycle_stage: string; purchases: number; total_spend: string; days_since_last_purchase: number | null }[] };

const LIFECYCLE = ["prospect", "new_customer", "repeat", "lapsed"];
const CATEGORIES = ["skincare", "makeup", "fragrance", "haircare", "bodycare"];

export default function Builder({ initial, initialName }: { initial: C; initialName?: string }) {
  const router = useRouter();
  const [c, setC] = useState<C>(initial);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [name, setName] = useState(initialName ? `${initialName} (copy)` : "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  // re-count the moment the criteria change
  useEffect(() => {
    const ctl = new AbortController();
    const t = setTimeout(() => {
      fetch("/api/segments/preview", { method: "POST", body: JSON.stringify(c), signal: ctl.signal })
        .then(r => r.json()).then(setPreview).catch(() => {});
    }, 250);
    return () => { clearTimeout(t); ctl.abort(); };
  }, [c]);

  const set = (k: string, v: unknown) => setC(prev => {
    const next = { ...prev } as Record<string, unknown>;
    if (v === "" || v === undefined || v === false || (Array.isArray(v) && v.length === 0)) delete next[k]; else next[k] = v;
    return next as C;
  });
  const numInput = (k: string, placeholder: string) => (
    <input type="number" min={0} value={(c[k] as number | undefined) ?? ""} placeholder={placeholder}
      onChange={e => set(k, e.target.value === "" ? "" : Number(e.target.value))}
      className="w-24 rounded border border-stone-300 bg-white px-2 py-1 text-sm" />
  );
  const select = (k: string, options: string[], any = "any") => (
    <select value={(c[k] as string | undefined) ?? ""} onChange={e => set(k, e.target.value)}
      className="rounded border border-stone-300 bg-white px-2 py-1 text-sm">
      <option value="">{any}</option>
      {options.map(o => <option key={o} value={o}>{o.replace("_", " ")}</option>)}
    </select>
  );

  async function save() {
    setError("");
    if (!name.trim()) { setError("Give the segment a name."); return; }
    setSaving(true);
    const r = await fetch("/api/segments", { method: "POST", body: JSON.stringify({ name, criteria: c }) });
    const j = await r.json();
    setSaving(false);
    if (!r.ok) { setError(j.error ?? "Could not save"); return; }
    router.push(`/segments/${j.segment_id}`);
  }

  const lifecycle = (c.lifecycle as string[] | undefined) ?? [];
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
      <div className="card space-y-4 text-sm">
        <div className="rounded border border-emerald-200 bg-emerald-50 px-3 py-2 text-emerald-900">
          <div className="flex flex-wrap items-center gap-3">
            <span className="font-medium">Send through</span>
            {(["email", "sms"] as const).map(ch => (
              <label key={ch} className="flex items-center gap-1">
                <input type="radio" checked={c.channel === ch} onChange={() => set("channel", ch)} /> {ch}
              </label>
            ))}
          </div>
          <p className="mt-1 text-xs">Consent for this channel and a usable address are always required. That rule lives in the database query, not in this form, so there is no box to switch it off.</p>
        </div>

        <Row label="Lifecycle stage">
          {LIFECYCLE.map(s => (
            <label key={s} className="mr-3 inline-flex items-center gap-1">
              <input type="checkbox" checked={lifecycle.includes(s)}
                onChange={e => set("lifecycle", e.target.checked ? [...lifecycle, s] : lifecycle.filter(x => x !== s))} /> {s.replace("_", " ")}
            </label>
          ))}
        </Row>
        <Row label="Days since last purchase">{numInput("min_days_since_purchase", "min")} to {numInput("max_days_since_purchase", "max")}</Row>
        <Row label="Number of purchases">{numInput("min_purchases", "min")} to {numInput("max_purchases", "max")}</Row>
        <Row label="Total spend at least (€)">{numInput("min_spend", "€")}</Row>
        <Row label="Value decile at least">{select("min_value_decile", ["10", "9", "8", "7", "6", "5"])}<span className="muted text-xs">10 = top 10% by spend</span></Row>
        <Row label="Bought category">{select("bought_category", CATEGORIES)}</Row>
        <Row label="Never bought category">{select("never_bought_category", CATEGORIES)}</Row>
        <Row label="Buys">{select("channel_preference", ["online", "store", "omnichannel"])}</Row>
        <Row label="First seen in">{select("acquisition_source", ["online_orders", "pos_tickets", "loyalty_signups"])}</Row>
        <Row label="Skin type">{select("skin_type", ["seca", "grasa", "mixta", "normal", "sensible"])}</Row>
        <Row label="Replenishment due">
          <label className="inline-flex items-center gap-1">
            <input type="checkbox" checked={c.replenishment_due === true} onChange={e => set("replenishment_due", e.target.checked)} />
            a replenishable product runs out between 21 days ago and 7 days from now
          </label>
        </Row>
        <Row label="Consent older than (days)">{numInput("consent_older_than_days", "days")}<span className="muted text-xs">for re-permission</span></Row>
      </div>

      <div className="space-y-4">
        <div className="card sticky top-4">
          <div className="text-sm muted">Matches right now</div>
          <div className="text-4xl font-semibold tabular-nums">{preview ? preview.count : "…"}</div>
          <div className="text-xs muted">{preview && `of ${preview.total} people`}</div>
          <ul className="mt-3 space-y-0.5 text-xs">
            {preview?.sample.map(s => (
              <li key={s.contact_id}><a className="link" href={`/contacts/${s.contact_id}`}>#{s.contact_id}</a> {s.first_name} {s.last_name} · {s.lifecycle_stage.replace("_", " ")} · {s.purchases} buys</li>
            ))}
          </ul>
          <div className="mt-4 space-y-2 border-t border-stone-200 pt-4">
            <input value={name} onChange={e => setName(e.target.value)} placeholder="Segment name"
              className="w-full rounded border border-stone-300 px-2 py-1.5 text-sm" />
            <button onClick={save} disabled={saving} className="w-full rounded bg-pink-700 px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50">
              {saving ? "Saving…" : "Save the rule"}
            </button>
            {error && <p className="text-xs text-red-700">{error}</p>}
            <p className="text-xs muted">Saves the criteria, not the people. Reopening it re-runs it.</p>
          </div>
        </div>
      </div>
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid items-center gap-2 sm:grid-cols-[200px_1fr]">
      <div className="font-medium text-stone-700">{label}</div>
      <div className="flex flex-wrap items-center gap-2">{children}</div>
    </div>
  );
}
