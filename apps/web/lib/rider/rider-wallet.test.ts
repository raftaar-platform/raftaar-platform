import { describe, expect, it } from "vitest";
import { parseWallet, type Wallet, walletView } from "./rider-wallet";

const must = (w: Wallet | null): Wallet => {
  if (!w) throw new Error("no wallet");
  return w;
};

const free = {
  level: 1,
  cod_deliveries: 20,
  deposit_minor: 0,
  cash_limit_minor: 300_000,
  parcel_cap: 10,
  cash_in_hand_minor: 100_000,
  cod_out_minor: 150_000,
};

describe("rider wallet (T-066)", () => {
  it("parses the server answer and rejects junk", () => {
    expect(parseWallet(null)).toBeNull();
    expect(parseWallet([1])).toBeNull();
    expect(parseWallet({ level: null, cash_in_hand_minor: 5 })?.employee).toBe(true);
    expect(parseWallet(free)?.parcelCap).toBe(10);
  });
  it("employee: BR-02 warn at Rs 25,000 and lock at Rs 30,000", () => {
    const w = must(parseWallet({ level: null, cash_in_hand_minor: 2_400_000 }));
    expect(walletView(w).cash).toBe("OK");
    expect(walletView(w, 100_000).cash).toBe("WARN");
    expect(walletView({ ...w, cashInHandMinor: 3_000_000 }).cash).toBe("LOCKED");
    expect(walletView(w).used).toBeNull();
  });
  it("freelancer: limit counts cash in hand and COD out, and offline COD moves between them", () => {
    const w = must(parseWallet(free));
    const v = walletView(w);
    expect(v.atLimit).toBe(false);
    expect(v.used).toBeCloseTo(250_000 / 300_000);
    expect(v.next).toEqual({ level: 2, limitMinor: 500_000, left: 30 });
    // a 50,000 parcel delivered offline: in hand +50k, out -50k — total unchanged
    expect(walletView(w, 50_000).used).toBeCloseTo(250_000 / 300_000);
    expect(walletView({ ...w, codOutMinor: 200_000 }).atLimit).toBe(true);
    expect(walletView({ ...w, level: 4 }).next).toBeNull();
  });
});
