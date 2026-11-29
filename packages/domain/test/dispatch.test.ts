import { describe, expect, it } from "vitest";
import {
  checkCustomerOffer,
  checkEligibility,
  distanceM,
  money,
  planOfferWaves,
  rankRiders,
  riderEarning,
  type PickupJob,
  type RiderCandidate,
} from "../src/index.js";

// F-6 Markaz, Islamabad (fake job location)
const pickup = { lat: 33.7294, lng: 73.0758 };
const job: PickupJob = { pickup, weightGrams: 2_000, hasCod: false };

/** Point roughly `km` kilometres north of the pickup. */
const north = (km: number) => ({ lat: pickup.lat + km / 111.2, lng: pickup.lng });

function rider(id: string, km: number, extra: Partial<RiderCandidate> = {}): RiderCandidate {
  return {
    riderId: id,
    online: true,
    active: true,
    location: north(km),
    locationAgeSeconds: 10,
    openJobs: 0,
    vehicle: "motorcycle",
    cashInHand: money(0, "PKR"),
    ...extra,
  };
}

describe("distance", () => {
  it("is about 1 km for 1/111.2 degree of latitude", () => {
    expect(distanceM(pickup, north(1))).toBeGreaterThan(990);
    expect(distanceM(pickup, north(1))).toBeLessThan(1010);
  });
});

describe("eligibility", () => {
  it("rejects offline, stale, busy, too-small and too-far riders", () => {
    expect(checkEligibility(rider("a", 1, { online: false }), job, 3000)).toMatchObject({
      reason: "OFFLINE",
    });
    expect(checkEligibility(rider("a", 1, { locationAgeSeconds: 300 }), job, 3000)).toMatchObject({
      reason: "STALE_LOCATION",
    });
    expect(checkEligibility(rider("a", 1, { openJobs: 3 }), job, 3000)).toMatchObject({
      reason: "AT_CAPACITY",
    });
    expect(
      checkEligibility(
        rider("a", 1, { vehicle: "bicycle" }),
        { ...job, weightGrams: 20_000 },
        3000,
      ),
    ).toMatchObject({ reason: "VEHICLE_TOO_SMALL" });
    expect(checkEligibility(rider("a", 4), job, 3000)).toMatchObject({ reason: "TOO_FAR" });
  });

  it("keeps COD jobs away from riders whose wallet is locked", () => {
    const full = rider("a", 1, { cashInHand: money(30_000_00, "PKR") });
    expect(checkEligibility(full, { ...job, hasCod: true }, 3000)).toMatchObject({
      reason: "WALLET_LOCKED",
    });
    expect(checkEligibility(full, job, 3000).eligible).toBe(true);
  });
});

describe("ranking and offer waves", () => {
  const riders = [rider("far", 2.5), rider("near", 0.5), rider("mid", 1.2), rider("out", 6)];

  it("ranks nearest first", () => {
    expect(rankRiders(riders, job, 3000).map((r) => r.riderId)).toEqual(["near", "mid", "far"]);
  });

  it("official rate: one rider at a time first, then everyone in range", () => {
    const waves = planOfferWaves(riders, job, "OFFICIAL");
    expect(waves.slice(0, 4)).toEqual([
      { radiusM: 3000, riderIds: ["near"], exclusive: true, seconds: 30 },
      { radiusM: 3000, riderIds: ["mid"], exclusive: true, seconds: 30 },
      { radiusM: 3000, riderIds: ["far"], exclusive: true, seconds: 30 },
      { radiusM: 3000, riderIds: ["near", "mid", "far"], exclusive: false, seconds: 120 },
    ]);
    // the 6 km rider only appears once the radius widens to 8 km
    const wide = waves.filter((w) => w.radiusM === 8000);
    expect(wide[0]).toEqual({ radiusM: 8000, riderIds: ["out"], exclusive: true, seconds: 30 });
  });

  it("customer offer: broadcast to everyone in range", () => {
    const waves = planOfferWaves(riders, job, "CUSTOMER_OFFER");
    expect(waves.every((w) => !w.exclusive)).toBe(true);
    expect(waves[0]?.riderIds).toEqual(["near", "mid", "far"]);
  });

  it("returns no waves when nobody is eligible", () => {
    expect(planOfferWaves([rider("x", 1, { online: false })], job, "OFFICIAL")).toEqual([]);
  });
});

describe("pricing", () => {
  const official = money(200_00, "PKR");

  it("accepts offers between 70% and 200% of the official rate", () => {
    expect(checkCustomerOffer(money(140_00, "PKR"), official)).toEqual({ ok: true });
    expect(checkCustomerOffer(money(400_00, "PKR"), official)).toEqual({ ok: true });
  });

  it("rejects offers outside the range and says the allowed range", () => {
    expect(checkCustomerOffer(money(139_99, "PKR"), official)).toMatchObject({
      ok: false,
      code: "BELOW_FLOOR",
      min: { amountMinor: 140_00 },
      max: { amountMinor: 400_00 },
    });
    expect(checkCustomerOffer(money(400_01, "PKR"), official)).toMatchObject({ code: "ABOVE_CAP" });
  });

  it("shows the rider's earning after commission", () => {
    expect(riderEarning(money(250_00, "PKR"), 1_500).amountMinor).toBe(212_50);
  });
});
