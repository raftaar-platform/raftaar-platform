/**
 * T-030 pricing engine. Golden cases were computed by a separate implementation written
 * directly from the SQL function private.quote and spot-checked against the live database
 * (draft PK v1 rate card, 30 Nov 2026). Rates are read from the seed migration, so a rate
 * change without updating these cases fails here.
 */
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { PricingError, quote, type PricingRate, type ServiceType } from "../src/index.js";

const migrationsDir = join(dirname(fileURLToPath(import.meta.url)), "../../../supabase/migrations");

function readMigration(suffix: string): string {
  const file = readdirSync(migrationsDir).find((f) => f.endsWith(suffix));
  if (!file) throw new Error(`${suffix} not found`);
  return readFileSync(join(migrationsDir, file), "utf8");
}

/** PK v1 launch rates, parsed from the seed migration. */
function launchRates(): PricingRate[] {
  const sql = readMigration("_seed_network_and_launch_rates.sql");
  const fixed = /r\.extra_rs \* 100, (\d+), (\d+), (\d+)/.exec(sql);
  if (!fixed) throw new Error("COD and insurance settings not found in seed migration");
  const [, codBps, codMin, insBps] = fixed.map(Number) as [number, number, number, number];
  return [
    ...sql.matchAll(/\('(intra_city|inter_city)',\s+(\d+),\s+(\d+),\s+(\d+),\s+(\d+)\)/g),
  ].map((m) => ({
    service: m[1] as ServiceType,
    originCityId: null,
    destinationCityId: null,
    weightFromG: Number(m[2]),
    weightToG: Number(m[3]),
    baseMinor: Number(m[4]) * 100,
    perExtraKgMinor: Number(m[5]) * 100,
    codFeeBps: codBps,
    codFeeMinMinor: codMin,
    insuranceBps: insBps,
  }));
}

// service, weight g, COD minor, tax bps, delivery, COD fee, tax, total, extra kg
const GOLDEN: readonly (readonly [
  ServiceType,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
])[] = [
  ["intra_city", 1, 0, 0, 30000, 0, 0, 30000, 0],
  ["intra_city", 250, 0, 0, 30000, 0, 0, 30000, 0],
  ["intra_city", 500, 0, 0, 30000, 0, 0, 30000, 0],
  ["intra_city", 501, 0, 0, 45000, 0, 0, 45000, 0],
  ["intra_city", 999, 0, 0, 45000, 0, 0, 45000, 0],
  ["intra_city", 1000, 0, 0, 45000, 0, 0, 45000, 0],
  ["intra_city", 1001, 0, 0, 75000, 0, 0, 75000, 0],
  ["intra_city", 1999, 0, 0, 75000, 0, 0, 75000, 0],
  ["intra_city", 2000, 0, 0, 75000, 0, 0, 75000, 0],
  ["intra_city", 2001, 0, 0, 160000, 0, 0, 160000, 0],
  ["intra_city", 4999, 0, 0, 160000, 0, 0, 160000, 0],
  ["intra_city", 5000, 0, 0, 160000, 0, 0, 160000, 0],
  ["intra_city", 5001, 0, 0, 192000, 0, 0, 192000, 1],
  ["intra_city", 6000, 0, 0, 192000, 0, 0, 192000, 1],
  ["intra_city", 6001, 0, 0, 224000, 0, 0, 224000, 2],
  ["intra_city", 7500, 0, 0, 256000, 0, 0, 256000, 3],
  ["intra_city", 10000, 0, 0, 320000, 0, 0, 320000, 5],
  ["intra_city", 25000, 0, 0, 800000, 0, 0, 800000, 20],
  ["inter_city", 1, 0, 0, 40000, 0, 0, 40000, 0],
  ["inter_city", 250, 0, 0, 40000, 0, 0, 40000, 0],
  ["inter_city", 500, 0, 0, 40000, 0, 0, 40000, 0],
  ["inter_city", 501, 0, 0, 65000, 0, 0, 65000, 0],
  ["inter_city", 999, 0, 0, 65000, 0, 0, 65000, 0],
  ["inter_city", 1000, 0, 0, 65000, 0, 0, 65000, 0],
  ["inter_city", 1001, 0, 0, 115000, 0, 0, 115000, 0],
  ["inter_city", 1999, 0, 0, 115000, 0, 0, 115000, 0],
  ["inter_city", 2000, 0, 0, 115000, 0, 0, 115000, 0],
  ["inter_city", 2001, 0, 0, 260000, 0, 0, 260000, 0],
  ["inter_city", 4999, 0, 0, 260000, 0, 0, 260000, 0],
  ["inter_city", 5000, 0, 0, 260000, 0, 0, 260000, 0],
  ["inter_city", 5001, 0, 0, 312000, 0, 0, 312000, 1],
  ["inter_city", 6000, 0, 0, 312000, 0, 0, 312000, 1],
  ["inter_city", 6001, 0, 0, 364000, 0, 0, 364000, 2],
  ["inter_city", 7500, 0, 0, 416000, 0, 0, 416000, 3],
  ["inter_city", 10000, 0, 0, 520000, 0, 0, 520000, 5],
  ["inter_city", 25000, 0, 0, 1300000, 0, 0, 1300000, 20],
  ["intra_city", 1, 1000, 0, 30000, 5000, 0, 35000, 0],
  ["intra_city", 1, 500000, 0, 30000, 5000, 0, 35000, 0],
  ["intra_city", 1, 512345, 0, 30000, 5123, 0, 35123, 0],
  ["intra_city", 1, 4999999, 0, 30000, 50000, 0, 80000, 0],
  ["intra_city", 5500, 250000, 0, 192000, 5000, 0, 197000, 1],
  ["intra_city", 5001, 1250050, 1600, 192000, 12500, 32720, 237220, 1],
  ["intra_city", 501, 0, 1600, 45000, 0, 7200, 52200, 0],
  ["intra_city", 2000, 0, 1700, 75000, 0, 12750, 87750, 0],
  ["intra_city", 10000, 300000, 1600, 320000, 5000, 52000, 377000, 5],
  ["intra_city", 800, 499950, 1500, 45000, 5000, 7500, 57500, 0],
  ["intra_city", 1000, 5000, 1600, 45000, 5000, 8000, 58000, 0],
  ["intra_city", 2500, 750025, 1600, 160000, 7500, 26800, 194300, 0],
  ["intra_city", 400, 100, 0, 30000, 5000, 0, 35000, 0],
  ["intra_city", 3000, 1000000, 1300, 160000, 10000, 22100, 192100, 0],
];

const rates = launchRates();
const base = { rates, currency: "PKR" as const, originCityId: "ISB", declaredMinor: 0 };

describe("pricing engine (T-030)", () => {
  it("reads 8 launch slabs with 1% COD fee, Rs 50 minimum, no insurance", () => {
    expect(rates).toHaveLength(8);
    expect(
      rates.every((r) => r.codFeeBps === 100 && r.codFeeMinMinor === 5000 && r.insuranceBps === 0),
    ).toBe(true);
  });

  it("has 50 golden cases", () => {
    expect(GOLDEN).toHaveLength(50);
  });

  it.each(GOLDEN)(
    "%s %i g, COD %i, tax %i bps",
    (service, weightG, codMinor, taxBps, fee, codFee, tax, total, extraKg) => {
      const q = quote({
        ...base,
        service,
        weightG,
        codMinor,
        taxBps,
        destinationCityId: service === "intra_city" ? "ISB" : "PEW",
      });
      expect([
        q.deliveryFee.amountMinor,
        q.codFee.amountMinor,
        q.tax.amountMinor,
        q.total.amountMinor,
        q.extraKg,
      ]).toEqual([fee, codFee, tax, total, extraKg]);
    },
  );

  it("prefers the most specific rate: route, then one end, then any", () => {
    const any = rates.find((r) => r.service === "inter_city" && r.weightToG === 500);
    if (!any) throw new Error("fixture");
    const originOnly = { ...any, originCityId: "ISB", baseMinor: 41_000 };
    const route = { ...any, originCityId: "ISB", destinationCityId: "PEW", baseMinor: 38_000 };
    const input = {
      ...base,
      service: "inter_city" as const,
      destinationCityId: "PEW",
      weightG: 300,
      codMinor: 0,
      taxBps: 0,
    };
    expect(quote({ ...input, rates: [any, originOnly] }).deliveryFee.amountMinor).toBe(41_000);
    expect(quote({ ...input, rates: [any, originOnly, route] }).deliveryFee.amountMinor).toBe(
      38_000,
    );
    expect(
      quote({ ...input, destinationCityId: "MUX", rates: [any, route] }).deliveryFee.amountMinor,
    ).toBe(40_000);
  });

  it("above the heaviest slab, a route-specific slab beats the general one", () => {
    const heavy = rates.find((r) => r.service === "inter_city" && r.weightToG === 5000);
    if (!heavy) throw new Error("fixture");
    const routeHeavy = {
      ...heavy,
      originCityId: "ISB",
      destinationCityId: "PEW",
      perExtraKgMinor: 40_000,
    };
    const q = quote({
      ...base,
      rates: [heavy, routeHeavy],
      service: "inter_city",
      destinationCityId: "PEW",
      weightG: 7000,
      codMinor: 0,
      taxBps: 0,
    });
    expect(q.extraKg).toBe(2);
    expect(q.deliveryFee.amountMinor).toBe(260_000 + 2 * 40_000);
  });

  it("charges insurance on the declared value and taxes it", () => {
    const insured = rates.map((r) => ({ ...r, insuranceBps: 50 }));
    const q = quote({
      ...base,
      rates: insured,
      service: "intra_city",
      destinationCityId: "ISB",
      weightG: 400,
      codMinor: 0,
      declaredMinor: 1_000_000,
      taxBps: 1600,
    });
    expect(q.insurance.amountMinor).toBe(5_000);
    expect(q.tax.amountMinor).toBe(5_600); // 16% of (30,000 + 5,000)
    expect(q.total.amountMinor).toBe(40_600);
  });

  it("refuses bad input and missing rates", () => {
    const input = {
      ...base,
      service: "intra_city" as const,
      destinationCityId: "ISB",
      codMinor: 0,
      taxBps: 0,
    };
    expect(() => quote({ ...input, weightG: 0 })).toThrow(PricingError);
    expect(() => quote({ ...input, weightG: 1.5 })).toThrow(PricingError);
    expect(() => quote({ ...input, weightG: 100, codMinor: -1 })).toThrow(PricingError);
    expect(() => quote({ ...input, weightG: 100, service: "partner" })).toThrow(PricingError);
  });

  it("uses the same banker's rounding as the database", () => {
    const sql = readMigration("_pickup_dispatch_engine.sql");
    expect(sql).toMatch(/% 10000 \* 2 < 10000/);
    expect(sql).toMatch(/% 2 = 0/);
  });
});

/** T-095 account tier: PK v1 account slabs, parsed from their migration. */
function accountRates(): PricingRate[] {
  const sql = readMigration("_account_pricing_tier.sql");
  const walkIn = launchRates();
  return [...sql.matchAll(/\('(intra_city|inter_city)',\s+(\d+),\s+(\d+),\s+(\d+)\)/g)].map((m) => {
    const w = walkIn.find((r) => r.service === m[1] && r.weightFromG === Number(m[2]));
    if (!w) throw new Error(`no walk-in slab for ${m[1]} from ${m[2]} g`);
    return {
      ...w,
      baseMinor: Number(m[3]) * 100,
      perExtraKgMinor: Number(m[4]) * 100,
      tier: "account",
    };
  });
}

// service, weight g, COD minor, delivery fee, COD fee (account tier, no tax)
const ACCOUNT_GOLDEN: readonly (readonly [ServiceType, number, number, number, number])[] = [
  ["intra_city", 500, 0, 20000, 0],
  ["intra_city", 501, 0, 28000, 0],
  ["intra_city", 1000, 0, 28000, 0],
  ["intra_city", 2000, 0, 45000, 0],
  ["intra_city", 5000, 0, 105000, 0],
  ["intra_city", 6500, 300000, 147000, 5000],
  ["inter_city", 400, 0, 26000, 0],
  ["inter_city", 1000, 0, 38000, 0],
  ["inter_city", 2000, 0, 65000, 0],
  ["inter_city", 5001, 1000000, 204000, 10000],
  ["inter_city", 10000, 0, 340000, 0],
];

describe("account price tier (T-095)", () => {
  const account = accountRates();
  const both = [...rates, ...account];
  const input = { ...base, originCityId: "ISB", codMinor: 0, taxBps: 0 };

  it("has 8 account slabs, each cheaper than its walk-in slab, same COD rules", () => {
    expect(account).toHaveLength(8);
    for (const a of account) {
      const w = rates.find((r) => r.service === a.service && r.weightFromG === a.weightFromG);
      expect(a.baseMinor).toBeLessThan(w?.baseMinor ?? 0);
      expect(a.perExtraKgMinor).toBeLessThanOrEqual(w?.perExtraKgMinor ?? 0);
      expect([a.codFeeBps, a.codFeeMinMinor]).toEqual([100, 5000]);
    }
  });

  it.each(ACCOUNT_GOLDEN)("%s %i g, COD %i", (service, weightG, codMinor, fee, codFee) => {
    const q = quote({
      ...input,
      rates: both,
      tier: "account",
      service,
      weightG,
      codMinor,
      destinationCityId: service === "intra_city" ? "ISB" : "PEW",
    });
    expect([q.deliveryFee.amountMinor, q.codFee.amountMinor]).toEqual([fee, codFee]);
  });

  it("walk-in quotes ignore account rates", () => {
    const q = quote({
      ...input,
      rates: both,
      service: "intra_city",
      destinationCityId: "ISB",
      weightG: 400,
    });
    expect(q.deliveryFee.amountMinor).toBe(30000);
  });

  it("never falls back to the other tier", () => {
    expect(() =>
      quote({
        ...input,
        rates,
        tier: "account",
        service: "intra_city",
        destinationCityId: "ISB",
        weightG: 400,
      }),
    ).toThrow(PricingError);
  });
});
