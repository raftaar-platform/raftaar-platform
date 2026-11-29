/**
 * T-031: property tests for rider cash limits (BR-02). Thousands of random delivery and
 * deposit sequences, from fixed seeds so any failure can be replayed exactly.
 */
import { describe, expect, it } from "vitest";
import {
  canTakeCodJob,
  type CashStatus,
  DEFAULT_CASH_LIMITS,
  money,
  riderCashStatus,
} from "../src/index.js";

/** Small deterministic PRNG (mulberry32). */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const int = (r: () => number, lo: number, hi: number) => lo + Math.floor(r() * (hi - lo + 1));

const LIMITS = DEFAULT_CASH_LIMITS.PKR;
if (!LIMITS) throw new Error("PKR cash limits missing");
const WARN = LIMITS.warnAt.amountMinor;
const LOCK = LIMITS.lockAt.amountMinor;
const MAX_COD = 15_000_00; // largest single COD parcel in the simulation
const RANK: Record<CashStatus, number> = { OK: 0, WARN: 1, LOCKED: 2 };
const pkr = (n: number) => money(n, "PKR");

interface Day {
  readonly maxCash: number;
  readonly gateErrors: number;
  readonly negative: boolean;
  readonly endStatusAfterFullDeposit: CashStatus;
}

/** One rider's day: random COD deliveries, prepaid deliveries and partial deposits. */
function simulate(seed: number, steps = 200): Day {
  const r = rng(seed);
  let cash = 0;
  let maxCash = 0;
  let gateErrors = 0;
  let negative = false;
  for (let i = 0; i < steps; i++) {
    const roll = r();
    if (roll < 0.6) {
      // a COD job is offered; dispatch only gives it if the rider may take it
      const amount = int(r, 1, MAX_COD);
      if (canTakeCodJob(pkr(cash))) cash += amount;
      else if (riderCashStatus(pkr(cash)) !== "LOCKED") gateErrors++;
    } else if (roll < 0.75) {
      // prepaid parcel: no cash changes hands
    } else {
      cash -= int(r, 0, cash); // deposit part (or all) of the cash at the hub
    }
    if (cash < 0) negative = true;
    if (riderCashStatus(pkr(cash)) === "LOCKED" && canTakeCodJob(pkr(cash))) gateErrors++;
    maxCash = Math.max(maxCash, cash);
  }
  return {
    maxCash,
    gateErrors,
    negative,
    endStatusAfterFullDeposit: riderCashStatus(pkr(0)),
  };
}

const SEEDS = Array.from({ length: 2000 }, (_, i) => i + 1);

describe("rider cash limits, random delivery sequences (T-031)", () => {
  it("COD jobs go to every rider below the lock and to nobody at or above it", () => {
    for (const s of SEEDS) expect(simulate(s).gateErrors, `seed ${s}`).toBe(0);
  });

  it("cash in hand never passes the lock by more than one parcel", () => {
    for (const s of SEEDS) expect(simulate(s).maxCash, `seed ${s}`).toBeLessThan(LOCK + MAX_COD);
  });

  it("cash in hand never goes negative", () => {
    for (const s of SEEDS) expect(simulate(s).negative, `seed ${s}`).toBe(false);
  });

  it("depositing everything always unlocks the rider", () => {
    for (const s of SEEDS.slice(0, 100)) expect(simulate(s).endStatusAfterFullDeposit).toBe("OK");
  });

  it("status never goes down as cash goes up", () => {
    const r = rng(42);
    for (let i = 0; i < 5000; i++) {
      const a = int(r, 0, LOCK * 2);
      const b = a + int(r, 0, LOCK);
      expect(RANK[riderCashStatus(pkr(b))]).toBeGreaterThanOrEqual(RANK[riderCashStatus(pkr(a))]);
    }
  });

  it("switches exactly at the limits, to the paisa", () => {
    expect(riderCashStatus(pkr(WARN - 1))).toBe("OK");
    expect(riderCashStatus(pkr(WARN))).toBe("WARN");
    expect(riderCashStatus(pkr(LOCK - 1))).toBe("WARN");
    expect(riderCashStatus(pkr(LOCK))).toBe("LOCKED");
    expect(canTakeCodJob(pkr(LOCK - 1))).toBe(true);
    expect(canTakeCodJob(pkr(LOCK))).toBe(false);
  });

  it("respects custom limits set per country", () => {
    const limits = { warnAt: pkr(1_000_00), lockAt: pkr(2_000_00) };
    const r = rng(7);
    for (let i = 0; i < 2000; i++) {
      const c = int(r, 0, 3_000_00);
      const expected: CashStatus = c >= 2_000_00 ? "LOCKED" : c >= 1_000_00 ? "WARN" : "OK";
      expect(riderCashStatus(pkr(c), limits)).toBe(expected);
    }
  });

  it("refuses to guess limits for a currency with none configured", () => {
    expect(() => riderCashStatus(money(1, "AED"))).toThrow();
  });
});
