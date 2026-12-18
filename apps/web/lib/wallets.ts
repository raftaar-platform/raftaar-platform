/** Rider wallet watch and overrides (T-142, FL-18, ADR 0028). Parsing and text only. */
export interface WalletRow {
  readonly rider: string;
  readonly name: string;
  readonly node: string;
  readonly cashMinor: number;
  readonly status: "OK" | "WARN" | "LOCKED";
  readonly manualLock: {
    readonly reason: string;
    readonly releaseRequested: boolean;
    readonly releaseRequestedByMe: boolean;
    readonly releaseReason: string | null;
  } | null;
  readonly unlock: {
    readonly id: string;
    readonly status: "PENDING" | "ACTIVE";
    readonly reason: string;
    readonly until: string;
    readonly requestedByMe: boolean;
  } | null;
  readonly unlocks7d: number;
}

type Row = Record<string, unknown>;
const obj = (v: unknown): Row | null => (v && typeof v === "object" ? (v as Row) : null);

export function parseWallets(v: unknown): WalletRow[] {
  if (!Array.isArray(v)) return [];
  return v.flatMap((x): WalletRow[] => {
    const r = obj(x);
    if (!r || typeof r.rider !== "string") return [];
    const status = r.status === "LOCKED" || r.status === "WARN" ? r.status : "OK";
    const m = obj(r.manual_lock);
    const u = obj(r.unlock);
    return [
      {
        rider: r.rider,
        name: String(r.name ?? ""),
        node: String(r.node ?? ""),
        cashMinor: Number(r.cash_minor) || 0,
        status,
        manualLock: m
          ? {
              reason: String(m.reason ?? ""),
              releaseRequested: m.release_requested === true,
              releaseRequestedByMe: m.release_requested_by_me === true,
              releaseReason: typeof m.release_reason === "string" ? m.release_reason : null,
            }
          : null,
        unlock:
          u && (u.status === "PENDING" || u.status === "ACTIVE")
            ? {
                id: String(u.id),
                status: u.status,
                reason: String(u.reason ?? ""),
                until: String(u.until ?? ""),
                requestedByMe: u.requested_by_me === true,
              }
            : null,
        unlocks7d: Number(r.unlocks_7d) || 0,
      },
    ];
  });
}

export const WALLET_RESULT: Record<string, string> = {
  ok: "Saved.",
  requested: "Release asked. A second finance or admin person must confirm it.",
  reason: "Write a reason of at least 5 characters.",
  manual_lock: "This rider is locked by finance. Release the lock first.",
  not_locked: "This rider's cash is under the lock limit, so there is nothing to unlock.",
  over_limit: "Cash is Rs 40,000 or more. The rider must deposit first.",
  too_many: "This rider already had 2 unlocks in the last 7 days.",
  already: "There is already a request or lock for this rider.",
  same_person: "Two-person rule: someone else must approve this.",
  decided: "Already decided.",
  expired: "The request expired at midnight. Ask again if needed.",
  no_rider: "Rider not found.",
  not_found: "Request not found.",
  failed: "Could not save. Try again.",
};
