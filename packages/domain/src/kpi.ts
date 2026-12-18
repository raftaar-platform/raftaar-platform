/**
 * Control-tower KPIs (T-147, Pack 4). Each KPI is a plain ratio or a duration computed in SQL
 * (public.kpi_summary); this module holds the arithmetic and the working targets used to colour
 * the dashboard. Targets are starting points, to be confirmed by the founder.
 */
export type KpiKey =
  "t1_payout" | "first_attempt" | "rto" | "cash_variance" | "hub_dwell" | "sync_lag";

export interface KpiTarget {
  readonly key: KpiKey;
  /** "min": the value should be at least the target; "max": at most. */
  readonly direction: "min" | "max";
  readonly target: number;
  readonly unit: "%" | "h" | "min";
}

export const KPI_TARGETS: readonly KpiTarget[] = [
  { key: "t1_payout", direction: "min", target: 95, unit: "%" },
  { key: "first_attempt", direction: "min", target: 85, unit: "%" },
  { key: "rto", direction: "max", target: 10, unit: "%" },
  { key: "cash_variance", direction: "max", target: 0.5, unit: "%" },
  { key: "hub_dwell", direction: "max", target: 24, unit: "h" },
  { key: "sync_lag", direction: "max", target: 15, unit: "min" },
];

/** Percent with one decimal; null when there is nothing to measure. */
export function ratioPercent(numerator: number, denominator: number): number | null {
  if (!(denominator > 0)) return null;
  return Math.round((numerator / denominator) * 1000) / 10;
}

export type KpiState = "good" | "bad" | "none";

export function kpiState(key: KpiKey, value: number | null): KpiState {
  if (value === null) return "none";
  const t = KPI_TARGETS.find((k) => k.key === key);
  if (!t) return "none";
  return (t.direction === "min" ? value >= t.target : value <= t.target) ? "good" : "bad";
}
