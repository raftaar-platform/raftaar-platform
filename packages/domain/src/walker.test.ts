import { describe, expect, it } from "vitest";
import { pkHour, validHours, validRadius, walkDistanceM, walkerJobFit, WALKER } from "./walker.js";

// Sample points around a bazaar (fake data): ~111 m per 0.001 degree of latitude.
const home = { lat: 28.42, lng: 70.3 };
const north = (m: number) => ({ lat: home.lat + m / 111_195, lng: home.lng });
const walker = { home, radiusM: 1000, fromHour: 9, toHour: 21 };
const noonPk = new Date("2026-12-24T07:00:00Z"); // 12:00 in Pakistan

describe("walker rules", () => {
  it("accepts a small job with pickup and drop near home in working hours", () => {
    const r = walkerJobFit(walker, { pickup: north(200), drop: north(800), weightG: 1200 }, noonPk);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.walkM).toBe(walkDistanceM(north(200), north(800)));
  });

  it("refuses heavy parcels, including exactly over 5 kg", () => {
    expect(
      walkerJobFit(walker, { pickup: north(1), drop: north(2), weightG: 5001 }, noonPk),
    ).toEqual({
      ok: false,
      code: "TOO_HEAVY",
    });
    expect(
      walkerJobFit(walker, { pickup: north(1), drop: north(2), weightG: 5000 }, noonPk).ok,
    ).toBe(true);
    expect(walkerJobFit(walker, { pickup: north(1), drop: north(2), weightG: 0 }, noonPk)).toEqual({
      ok: false,
      code: "TOO_HEAVY",
    });
  });

  it("needs both ends inside the radius", () => {
    expect(
      walkerJobFit(walker, { pickup: north(1500), drop: north(10), weightG: 500 }, noonPk),
    ).toEqual({ ok: false, code: "PICKUP_OUTSIDE" });
    expect(
      walkerJobFit(walker, { pickup: north(10), drop: north(1500), weightG: 500 }, noonPk),
    ).toEqual({ ok: false, code: "DROP_OUTSIDE" });
  });

  it("caps the walk between pickup and drop", () => {
    const wide = { ...walker, radiusM: 3000 };
    const south = { lat: home.lat - 2900 / 111_195, lng: home.lng };
    expect(walkerJobFit(wide, { pickup: north(2900), drop: south, weightG: 500 }, noonPk)).toEqual({
      ok: false,
      code: "WALK_TOO_LONG",
    });
  });

  it("respects the walker's hours in Pakistan time", () => {
    const job = { pickup: north(10), drop: north(20), weightG: 500 };
    expect(walkerJobFit(walker, job, new Date("2026-12-24T03:59:00Z"))).toEqual({
      ok: false,
      code: "OFF_HOURS",
    }); // 08:59 PKT
    expect(walkerJobFit(walker, job, new Date("2026-12-24T04:00:00Z")).ok).toBe(true); // 09:00
    expect(walkerJobFit(walker, job, new Date("2026-12-24T16:00:00Z"))).toEqual({
      ok: false,
      code: "OFF_HOURS",
    }); // 21:00 is the end
    expect(pkHour(new Date("2026-12-24T20:30:00Z"))).toBe(1);
  });

  it("validates radius and hours", () => {
    expect(WALKER.radiusChoicesM.every(validRadius)).toBe(true);
    expect(validRadius(499)).toBe(false);
    expect(validRadius(3001)).toBe(false);
    expect(validRadius(1000.5)).toBe(false);
    expect(validHours(0, 24)).toBe(true);
    expect(validHours(9, 9)).toBe(false);
    expect(validHours(-1, 5)).toBe(false);
    expect(
      walkerJobFit({ ...walker, radiusM: 100 }, { pickup: home, drop: home, weightG: 1 }, noonPk),
    ).toEqual({
      ok: false,
      code: "BAD_RADIUS",
    });
  });
});
