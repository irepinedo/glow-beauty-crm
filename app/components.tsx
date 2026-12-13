import { STAGE_STYLE } from "@/lib/format";

export function Stage({ stage }: { stage: string }) {
  return (
    <span className={`inline-block rounded px-1.5 py-0.5 text-xs font-medium ring-1 ${STAGE_STYLE[stage] ?? "bg-stone-100 ring-stone-200"}`}>
      {stage.replace("_", " ")}
    </span>
  );
}

export function Consent({ label, on, reachable }: { label: string; on: boolean; reachable?: boolean }) {
  const cls = on && reachable !== false
    ? "bg-emerald-50 text-emerald-800 ring-emerald-200"
    : on ? "bg-amber-50 text-amber-800 ring-amber-200" : "bg-stone-100 text-stone-500 ring-stone-200";
  const title = on && reachable === false ? "consent given but no usable address" : on ? "consent given" : "no consent";
  return (
    <span title={title} className={`inline-block rounded px-1.5 py-0.5 text-xs font-medium ring-1 ${cls}`}>
      {label} {on ? (reachable === false ? "✓ (no address)" : "✓") : "✕"}
    </span>
  );
}

export function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="card">
      <div className="text-sm muted">{label}</div>
      <div className="mt-1 text-2xl font-semibold tabular-nums">{value}</div>
      {sub && <div className="mt-1 text-xs muted">{sub}</div>}
    </div>
  );
}
