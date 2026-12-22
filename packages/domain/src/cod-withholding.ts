/**
 * Income tax withheld on COD for e-commerce sellers (T-175, ADR 0033). Mirrors
 * private.parcels_post_withholding(): official rates from withholding_rules, 2% for sellers on
 * FBR's Active Taxpayers List, 4% otherwise (UNKNOWN counts as not active). Counter walk-ins
 * are not withheld.
 */
export type AtlStatus = "ACTIVE" | "NOT_ACTIVE" | "UNKNOWN";
export type BookingChannel = "seller_portal" | "api" | "counter" | "marketplace";

export interface WithholdingRule {
  readonly atlRateBps: number;
  readonly nonAtlRateBps: number;
}

export const withholdingRateBps = (rule: WithholdingRule, atl: AtlStatus): number =>
  atl === "ACTIVE" ? rule.atlRateBps : rule.nonAtlRateBps;

/** Amount withheld on one delivered parcel, in minor units (rounded half up). */
export function codWithholdingMinor(
  codMinor: number,
  channel: BookingChannel,
  atl: AtlStatus,
  rules: readonly WithholdingRule[],
): number {
  if (!Number.isFinite(codMinor) || codMinor <= 0 || channel === "counter") return 0;
  return rules.reduce(
    (sum, r) => sum + Math.round((codMinor * withholdingRateBps(r, atl)) / 10000),
    0,
  );
}

/** NTN: 7 digits with an optional check digit, or a 13-digit CNIC used as NTN. */
export const isValidNtn = (ntn: string): boolean =>
  /^[0-9]{7}(-?[0-9])?$|^[0-9]{13}$/.test(ntn.replace(/\s/g, ""));

/** Why a deposit of withheld tax with FBR cannot be recorded or approved (T-176), or null. */
export function whtDepositProblem(d: {
  readonly amountMinor: number;
  readonly outstandingMinor: number;
  readonly cpr: string;
  readonly recordedBy: string;
  readonly approver?: string;
}): "amount" | "more_than_withheld" | "cpr" | "same_person" | null {
  if (!Number.isInteger(d.amountMinor) || d.amountMinor <= 0) return "amount";
  if (!/^[A-Za-z0-9-]{6,40}$/.test(d.cpr)) return "cpr";
  if (d.amountMinor > d.outstandingMinor) return "more_than_withheld";
  if (d.approver !== undefined && d.approver === d.recordedBy) return "same_person";
  return null;
}
