// T-560 (ADR 0044): marketplace listing rules, the same checks the database makes, so the seller
// form can explain a problem before saving. Prices are whole rupees in the form, minor units stored.

export type ListingStatus = "draft" | "review" | "live" | "paused" | "rejected" | "removed";
export type ListingAction = "submit" | "pause" | "resume" | "remove";

export interface ListingInput {
  titleEn: string;
  titleUr?: string | null;
  descriptionEn?: string | null;
  descriptionUr?: string | null;
  priceRupees: number;
  compareAtRupees?: number | null;
  returnDays: number;
}

export type ListingProblem = "title" | "description" | "price" | "compare_at" | "return_days";

export const LISTING_PRICE_MIN_RUPEES = 1;
export const LISTING_PRICE_MAX_RUPEES = 500_000;
export const LISTING_RETURN_DAYS_MAX = 30;

const len = (s: string | null | undefined): number => (s ?? "").trim().length;

/** First problem with a listing, or null when it can be saved. */
export function listingProblem(x: ListingInput): ListingProblem | null {
  if (len(x.titleEn) < 3 || len(x.titleEn) > 120) return "title";
  if (len(x.titleUr) > 0 && (len(x.titleUr) < 3 || len(x.titleUr) > 120)) return "title";
  if (len(x.descriptionEn) > 2000 || len(x.descriptionUr) > 2000) return "description";
  if (
    !Number.isFinite(x.priceRupees) ||
    x.priceRupees < LISTING_PRICE_MIN_RUPEES ||
    x.priceRupees > LISTING_PRICE_MAX_RUPEES
  )
    return "price";
  if (
    x.compareAtRupees !== null &&
    x.compareAtRupees !== undefined &&
    !(x.compareAtRupees > x.priceRupees)
  )
    return "compare_at";
  if (!Number.isInteger(x.returnDays) || x.returnDays < 0 || x.returnDays > LISTING_RETURN_DAYS_MAX)
    return "return_days";
  return null;
}

/** Whole rupees (up to 2 decimals) to minor units. */
export const rupeesToMinor = (rupees: number): number => Math.round(rupees * 100);

/** What a seller may do with a listing in each status (the database enforces the same). */
export function listingActions(status: ListingStatus): ListingAction[] {
  switch (status) {
    case "draft":
    case "rejected":
      return ["submit", "remove"];
    case "review":
      return ["remove"];
    case "live":
      return ["pause", "remove"];
    case "paused":
      return ["resume", "remove"];
    case "removed":
      return [];
  }
}

/** Percent off when a "was" price is shown, rounded down; null when there is none. */
export function percentOff(priceMinor: number, compareAtMinor: number | null): number | null {
  if (compareAtMinor === null || compareAtMinor <= priceMinor) return null;
  return Math.floor(((compareAtMinor - priceMinor) / compareAtMinor) * 100);
}
