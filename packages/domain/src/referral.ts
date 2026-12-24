/**
 * Seller referrals (T-074, ADR 0038; amounts approved by the founder 24 Dec 2026).
 * Mirrors the database rules in the seller_referrals migration.
 *
 * - The new seller gets Rs 20 credited on each of their first 10 delivered parcels.
 * - The referrer gets Rs 1,000 when the new seller's 50th parcel is delivered within 60 days
 *   of joining; the reward is held 14 days, then released unless flagged for review.
 * - At most 10 rewarded referrals per referrer per year.
 * - Blocked: referring yourself (same seller or same owner, phone, pickup address or CNIC) and
 *   rings (A refers B after B referred A). Shared payout details are flagged for review.
 */
export const REFERRAL = {
  referrerRewardMinor: 100000,
  milestoneParcels: 50,
  windowDays: 60,
  newcomerPerParcelMinor: 2000,
  newcomerParcels: 10,
  capPerYear: 10,
  holdDays: 14,
  applyWithinDays: 30,
} as const;

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O, 1/I

/** Referral codes look like RX-7K2M9P: easy to read aloud and type on a phone. */
export const isReferralCode = (v: string): boolean =>
  new RegExp(`^RX-[${CODE_ALPHABET}]{6}$`).test(v.trim().toUpperCase());

export const normaliseReferralCode = (v: string): string =>
  v
    .trim()
    .toUpperCase()
    .replace(/^RX(?!-)/, "RX-");

export interface SellerIdentity {
  readonly sellerId: string;
  readonly ownerIds: readonly string[];
  readonly phone: string | null;
  readonly pickupAddress: string | null;
  readonly cnicHashes: readonly string[];
}

const norm = (s: string | null) => (s ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");

/** Why a referral is not allowed, or null when it is. */
export function referralBlock(
  referrer: SellerIdentity,
  newcomer: SellerIdentity,
  newcomerReferredReferrer: boolean,
): "self" | "ring" | null {
  const shared = (a: readonly string[], b: readonly string[]) => a.some((x) => b.includes(x));
  if (
    referrer.sellerId === newcomer.sellerId ||
    shared(referrer.ownerIds, newcomer.ownerIds) ||
    (referrer.phone !== null && referrer.phone === newcomer.phone) ||
    (norm(referrer.pickupAddress).length >= 10 &&
      norm(referrer.pickupAddress) === norm(newcomer.pickupAddress)) ||
    shared(referrer.cnicHashes, newcomer.cnicHashes)
  ) {
    return "self";
  }
  return newcomerReferredReferrer ? "ring" : null;
}

/** Newcomer credit for their n-th delivered parcel (1-based). */
export const newcomerCredit = (n: number): number =>
  n >= 1 && n <= REFERRAL.newcomerParcels ? REFERRAL.newcomerPerParcelMinor : 0;

/** True when this delivery is the one that qualifies the referral. */
export const qualifies = (deliveredCount: number, daysSinceJoin: number): boolean =>
  deliveredCount === REFERRAL.milestoneParcels && daysSinceJoin <= REFERRAL.windowDays;

/**
 * Rider referrals (T-074 (riders), ADR 0038; amounts from the approved research, 24 Dec 2026).
 * Mirrors the rider_referrals migration.
 *
 * - The new rider gets Rs 500 on the next payout at their 50th delivery within 60 days of joining.
 * - The referrer gets Rs 1,500 when the new rider reaches 100 deliveries within 30 days of
 *   joining; held 14 days, and released only if the new rider has no cash left to hand in.
 * - At most 5 rewarded referrals per referrer per calendar month.
 * - Blocked: same person, same phone or CNIC, and rings.
 */
export const RIDER_REFERRAL = {
  referrerRewardMinor: 150000,
  referrerMilestone: 100,
  referrerWindowDays: 30,
  newcomerRewardMinor: 50000,
  newcomerMilestone: 50,
  newcomerWindowDays: 60,
  capPerMonth: 5,
  holdDays: 14,
  applyWithinDays: 30,
} as const;

/** Rider codes start RD- so a rider code is never mistaken for a seller code. */
export const isRiderReferralCode = (v: string): boolean =>
  new RegExp(`^RD-[${CODE_ALPHABET}]{6}$`).test(v.trim().toUpperCase());

export const normaliseRiderReferralCode = (v: string): string =>
  v
    .trim()
    .toUpperCase()
    .replace(/^RD(?!-)/, "RD-");

/** What a delivery count earns, given days since the new rider joined. */
export function riderReferralStep(
  deliveries: number,
  daysSinceJoin: number,
): { readonly newcomer: boolean; readonly referrer: "pending" | "hold" | "expired" } {
  const r = RIDER_REFERRAL;
  return {
    newcomer: deliveries >= r.newcomerMilestone && daysSinceJoin <= r.newcomerWindowDays,
    referrer:
      daysSinceJoin > r.referrerWindowDays
        ? "expired"
        : deliveries >= r.referrerMilestone
          ? "hold"
          : "pending",
  };
}

/** The referrer is paid after the hold only when the new rider has handed in all cash. */
export const riderRewardReleasable = (cashInHandMinor: number, holdEnded: boolean): boolean =>
  holdEnded && cashInHandMinor === 0;

/**
 * Customer referrals (T-074, ADR 0038; founder approved the design on 24 Dec 2026).
 * Mirrors the customer_referrals migration.
 *
 * - The new customer gets Rs 50 credit as soon as they enter a code; it is taken off the price
 *   of their first home-pickup booking, so the rider collects Rs 50 less.
 * - The referrer gets Rs 50 credit when the new customer's first booking is delivered and paid;
 *   it comes off the referrer's next booking.
 * - At most 10 rewarded referrals per referrer per calendar month.
 */
export const CUSTOMER_REFERRAL = {
  newcomerCreditMinor: 5000,
  referrerCreditMinor: 5000,
  capPerMonth: 10,
  applyWithinDays: 30,
} as const;

/** Customer codes start RC- (seller RX-, rider RD-). */
export const isCustomerReferralCode = (v: string): boolean =>
  new RegExp(`^RC-[${CODE_ALPHABET}]{6}$`).test(v.trim().toUpperCase());

export const normaliseCustomerReferralCode = (v: string): string =>
  v
    .trim()
    .toUpperCase()
    .replace(/^RC(?!-)/, "RC-");

/**
 * Credit used on one booking: up to Rs 50, and always leaving at least Re 1 to pay, so the rider
 * always collects and records a payment.
 */
export function creditToUse(
  balanceMinor: number,
  totalMinor: number,
): { readonly creditMinor: number; readonly payMinor: number } {
  const creditMinor = Math.max(
    0,
    Math.min(balanceMinor, CUSTOMER_REFERRAL.newcomerCreditMinor, totalMinor - 100),
  );
  return { creditMinor, payMinor: totalMinor - creditMinor };
}
