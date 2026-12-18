/** KPI dashboard (T-147): turns kpi_summary into six tiles. */
import { type KpiKey, kpiState, type KpiState, KPI_TARGETS, ratioPercent } from "@raftaar/domain";

export interface KpiTile {
  readonly key: KpiKey;
  readonly title: string;
  readonly value: number | null;
  readonly unit: string;
  readonly detail: string;
  readonly target: string;
  readonly state: KpiState;
}

type Row = Record<string, unknown>;
const obj = (v: unknown): Row => (v && typeof v === "object" ? (v as Row) : {});
const n = (v: unknown) => Number(v) || 0;
const rs = (minor: number) => `Rs ${Math.round(minor / 100).toLocaleString("en-PK")}`;

function target(key: KpiKey): string {
  const t = KPI_TARGETS.find((k) => k.key === key);
  return t
    ? `${t.direction === "min" ? "≥" : "≤"} ${t.target}${t.unit === "%" ? "%" : ` ${t.unit}`}`
    : "";
}

export function kpiTiles(v: unknown): KpiTile[] {
  const k = obj(v);
  const t1 = obj(k.t1_payout);
  const fa = obj(k.first_attempt);
  const rto = obj(k.rto);
  const cv = obj(k.cash_variance);
  const dw = obj(k.hub_dwell);
  const sl = obj(k.sync_lag);
  const tile = (
    key: KpiKey,
    title: string,
    value: number | null,
    unit: string,
    detail: string,
  ): KpiTile => ({
    key,
    title,
    value,
    unit,
    detail,
    target: target(key),
    state: kpiState(key, value),
  });
  return [
    tile(
      "t1_payout",
      "Seller payouts on time (T+1)",
      ratioPercent(n(t1.on_time), n(t1.paid)),
      "%",
      `${n(t1.on_time)} of ${n(t1.paid)} paid by the due time · ${n(t1.overdue_now)} overdue now`,
    ),
    tile(
      "first_attempt",
      "Delivered on the first attempt",
      ratioPercent(n(fa.first_attempt), n(fa.delivered)),
      "%",
      `${n(fa.first_attempt)} of ${n(fa.delivered)} door deliveries`,
    ),
    tile(
      "rto",
      "Returned to seller (RTO)",
      ratioPercent(n(rto.returned), n(rto.outcomes)),
      "%",
      `${n(rto.returned)} of ${n(rto.outcomes)} parcels that reached an outcome`,
    ),
    tile(
      "cash_variance",
      "Cash variance at day close",
      ratioPercent(n(cv.abs_difference_minor), n(cv.expected_minor)),
      "%",
      `${rs(n(cv.abs_difference_minor))} off ${rs(n(cv.expected_minor))} · ${n(cv.closes)} closes, ${n(cv.short_closes)} short`,
    ),
    tile(
      "hub_dwell",
      "Time in hub (median)",
      n(dw.exits) ? n(dw.median_hours) : null,
      "h",
      `${n(dw.exits)} parcels left a hub`,
    ),
    tile(
      "sync_lag",
      "Offline sync lag (p95)",
      n(sl.events) ? n(sl.p95_minutes) : null,
      "min",
      `median ${n(sl.p50_minutes)} min · ${n(sl.events)} events from phones`,
    ),
  ];
}

/** Pakistan date range from the query: default the last 30 days, at most a year. */
export function kpiRange(from: unknown, to: unknown, today: string): { from: string; to: string } {
  const ok = (v: unknown) =>
    typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));
  const t = ok(to) && (to as string) <= today ? (to as string) : today;
  const def = new Date(Date.parse(t) - 29 * 86_400_000).toISOString().slice(0, 10);
  let f = ok(from) ? (from as string) : def;
  if (f > t || Date.parse(t) - Date.parse(f) > 366 * 86_400_000) f = def;
  return { from: f, to: t };
}
