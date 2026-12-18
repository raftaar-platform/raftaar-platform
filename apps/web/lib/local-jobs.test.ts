import { describe, expect, it } from "vitest";
import { mapsLink, parseLocalJob, parseLocation } from "./local-jobs";

describe("local jobs", () => {
  it("reads locations from links and numbers", () => {
    expect(parseLocation("33.7215, 73.0433")).toEqual({ lat: 33.7215, lng: 73.0433 });
    expect(parseLocation("https://www.google.com/maps/place/x/@33.7215,73.0433,17z")).toEqual({
      lat: 33.7215,
      lng: 73.0433,
    });
    expect(parseLocation("https://maps.google.com/?q=33.7215,73.0433")).toEqual({
      lat: 33.7215,
      lng: 73.0433,
    });
    expect(parseLocation("https://maps.google.com/?q=33.7215%2C73.0433")).toEqual({
      lat: 33.7215,
      lng: 73.0433,
    });
    expect(parseLocation("F-10 Markaz")).toBeNull();
    expect(parseLocation("95.1,73.0")).toBeNull();
  });
  it("reads a job and builds a map link", () => {
    const j = parseLocalJob({
      id: "j1",
      ref: "RXL-000001",
      status: "ASSIGNED",
      pickup_lat: 33.7,
      pickup_lng: 73.05,
      rider_earning_minor: 19200,
    });
    expect(j.earningMinor).toBe(19200);
    expect(mapsLink(33.7, 73.05)).toContain("destination=33.7,73.05");
  });
});
