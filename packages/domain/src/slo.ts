/**
 * Service-level checks watched every 5 minutes (T-150). Mirrors private.slo_checks():
 * a check passes while its value is at or under the limit.
 */
export const SLO_LIMITS = {
  email_queue: 15, // oldest unsent email, minutes
  email_failed: 5, // failed emails in 24 hours
  job_queue: 15, // oldest waiting background job, minutes
  jobs_dead: 0, // background jobs given up in 24 hours
  sync_lag: 15, // oldest unprocessed phone sync, minutes
  payouts_late: 0, // seller payouts past their due time
  app_errors: 5, // new app errors in the last hour
} as const;

export type SloCheck = keyof typeof SLO_LIMITS;

export const sloOk = (check: SloCheck, value: number): boolean =>
  Number.isFinite(value) && value <= SLO_LIMITS[check];

/** Areas on the public status page and the checks behind each. */
export const STATUS_AREAS: Readonly<Record<string, readonly SloCheck[]>> = {
  emails: ["email_queue", "email_failed"],
  tracking_updates: ["job_queue", "jobs_dead", "sync_lag"],
  seller_payouts: ["payouts_late"],
  website: ["app_errors"],
};

/** Which alerts to open and which to clear, given the latest values and the open alerts. */
export function alertChanges(
  values: Partial<Record<SloCheck, number>>,
  open: readonly string[],
): { open: SloCheck[]; clear: string[] } {
  const failing = (Object.keys(values) as SloCheck[]).filter((c) => !sloOk(c, values[c] as number));
  return {
    open: failing.filter((c) => !open.includes(c)),
    clear: open.filter((c) => !failing.includes(c as SloCheck)),
  };
}
