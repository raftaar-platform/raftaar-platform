import { describe, expect, it } from "vitest";
import {
  CARRIER_TEXT,
  carrierErrorFrom,
  cnicLast4,
  isTravelMode,
  parseCarrierApplication,
  routeText,
  travelDays,
} from "./carrier-apply";

describe("community carrier application (T-300)", () => {
  it("keeps valid weekdays only, sorted and once each", () => {
    expect(travelDays(["5", "1", "5", "9", "x", 7])).toEqual([1, 5, 7]);
    expect(travelDays([])).toEqual([]);
  });
  it("takes exactly 4 CNIC digits", () => {
    expect(cnicLast4(" 1234 ")).toBe("1234");
    expect(cnicLast4("123")).toBeNull();
    expect(cnicLast4("35202-1234567-1")).toBeNull();
  });
  it("writes the route for each language", () => {
    expect(routeText("en", "Islamabad", "Taxila")).toBe("Islamabad → Taxila");
    expect(routeText("ur", "Islamabad", "Taxila")).toBe("Islamabad سے Taxila تک");
  });
  it("knows the travel modes", () => {
    expect(isTravelMode("bus")).toBe(true);
    expect(isTravelMode("rocket")).toBe(false);
  });
  it("maps database errors", () => {
    expect(carrierErrorFrom("PHONE_IN_USE")).toBe("phone_in_use");
    expect(carrierErrorFrom("ROUTE_REQUIRED")).toBe("route");
    expect(carrierErrorFrom("AREA_NOT_SERVED")).toBe("area");
    expect(carrierErrorFrom("something else")).toBe("failed");
  });
  it("parses the application", () => {
    expect(parseCarrierApplication(null)).toBeNull();
    expect(
      parseCarrierApplication({
        status: "REJECTED",
        reason: "CNIC digits do not match",
        from_city: "Islamabad",
        to_city: "Taxila",
        days: [5, 1],
        mode: "bus",
      }),
    ).toEqual({
      status: "REJECTED",
      reason: "CNIC digits do not match",
      fromCity: "Islamabad",
      toCity: "Taxila",
      days: [1, 5],
      mode: "bus",
    });
  });
  it("has every error and mode in both languages", () => {
    for (const lang of ["en", "ur"] as const) {
      expect(Object.keys(CARRIER_TEXT[lang].errors)).toHaveLength(10);
      expect(Object.keys(CARRIER_TEXT[lang].modes)).toHaveLength(6);
      expect(Object.keys(CARRIER_TEXT[lang].dayNames)).toHaveLength(7);
    }
  });
});
