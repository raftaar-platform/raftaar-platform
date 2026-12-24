// T-300 slice 2: community carrier route offers and tamper-bag IDs (ADR 0042).
// Pure rules shared by the hub and carrier screens; the database enforces the same rules.

export const MAX_BAGS_PER_OFFER = 10;
export const MAX_OFFER_KG = 25;
export const MAX_DAYS_AHEAD = 14;

const BAG_ID = /^[A-Z0-9-]{4,30}$/;

/** Upper-case, trim and drop spaces; null when it cannot be a tamper-bag number. */
export function normalBagId(raw: string): string | null {
  const v = raw.trim().toUpperCase().replace(/\s+/g, "");
  return BAG_ID.test(v) ? v : null;
}

export type BagListError = "none" | "too_many" | "bad_id" | "duplicate";

/** Bag IDs typed or scanned one per line (or comma separated). */
export function parseBagIds(text: string): {
  readonly ids: string[];
  readonly error: BagListError | null;
} {
  const parts = text
    .split(/[\n,;]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (parts.length === 0) return { ids: [], error: "none" };
  if (parts.length > MAX_BAGS_PER_OFFER) return { ids: [], error: "too_many" };
  const ids: string[] = [];
  for (const p of parts) {
    const id = normalBagId(p);
    if (!id) return { ids: [], error: "bad_id" };
    if (ids.includes(id)) return { ids: [], error: "duplicate" };
    ids.push(id);
  }
  return { ids, error: null };
}

/** What a hub scanned against what the offer lists. */
export function compareBags(
  expected: readonly string[],
  scanned: readonly string[],
): { readonly missing: string[]; readonly extra: string[]; readonly allPresent: boolean } {
  const exp = new Set(expected);
  const got = new Set(scanned);
  const missing = expected.filter((b) => !got.has(b));
  const extra = [...got].filter((b) => !exp.has(b));
  return { missing, extra, allPresent: missing.length === 0 && extra.length === 0 };
}

/** A carrier's usual route matches an offer in either direction (they travel back too). */
export function routeMatches(
  carrier: { readonly fromNode: string; readonly toNode: string },
  offer: { readonly originNode: string; readonly destinationNode: string },
): boolean {
  return (
    (carrier.fromNode === offer.originNode && carrier.toNode === offer.destinationNode) ||
    (carrier.fromNode === offer.destinationNode && carrier.toNode === offer.originNode)
  );
}

/** ISO weekday (1 = Monday .. 7 = Sunday) of a YYYY-MM-DD date. */
export function isoWeekday(date: string): number {
  const d = new Date(`${date}T00:00:00Z`).getUTCDay();
  return d === 0 ? 7 : d;
}

/** The offer's day is one of the carrier's usual travel days. */
export const travelsThatDay = (days: readonly number[], date: string): boolean =>
  days.includes(isoWeekday(date));

export type OfferStatus = "OPEN" | "ACCEPTED" | "HANDED_OVER" | "RECEIVED" | "CANCELLED";
export type OfferAction = "accept" | "handover" | "receive" | "cancel";

const NEXT: Record<
  OfferAction,
  { readonly from: readonly OfferStatus[]; readonly to: OfferStatus }
> = {
  accept: { from: ["OPEN"], to: "ACCEPTED" },
  handover: { from: ["ACCEPTED"], to: "HANDED_OVER" },
  receive: { from: ["HANDED_OVER"], to: "RECEIVED" },
  cancel: { from: ["OPEN", "ACCEPTED"], to: "CANCELLED" },
};

/** Next status for an action, or null when the action is not allowed now. */
export function nextOfferStatus(status: OfferStatus, action: OfferAction): OfferStatus | null {
  const rule = NEXT[action];
  return rule.from.includes(status) ? rule.to : null;
}

/** Offer date must be today (Pakistan) up to MAX_DAYS_AHEAD days ahead. */
export function offerDateOk(date: string, todayPk: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const diff = (Date.parse(`${date}T00:00:00Z`) - Date.parse(`${todayPk}T00:00:00Z`)) / 86_400_000;
  return Number.isInteger(diff) && diff >= 0 && diff <= MAX_DAYS_AHEAD;
}

export const offerKgOk = (kg: number): boolean =>
  Number.isFinite(kg) && kg > 0 && kg <= MAX_OFFER_KG;
