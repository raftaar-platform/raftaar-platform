import { describe, expect, it } from "vitest";
import { parseWallets, WALLET_RESULT } from "./wallets";

describe("wallet watch", () => {
  it("reads rows with overrides", () => {
    const r = parseWallets([
      {
        rider: "r1",
        name: "Ahmed",
        node: "ISB-HUB-01",
        cash_minor: 3200000,
        status: "LOCKED",
        manual_lock: null,
        unlock: {
          id: "o1",
          status: "PENDING",
          reason: "Bank closed",
          until: "2026-12-18T19:00:00Z",
          requested_by_me: true,
        },
        unlocks_7d: 1,
      },
      { nope: true },
    ]);
    expect(r).toHaveLength(1);
    expect(r[0]?.unlock?.requestedByMe).toBe(true);
    expect(r[0]?.status).toBe("LOCKED");
    expect(parseWallets(null)).toEqual([]);
  });
  it("has text for every database answer", () => {
    for (const k of ["ok", "reason", "over_limit", "too_many", "same_person", "requested"]) {
      expect(WALLET_RESULT[k]).toBeTruthy();
    }
  });
});
