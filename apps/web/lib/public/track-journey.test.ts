import { describe, expect, it } from "vitest";
import { STATUS } from "../shared/status";
import { nextStep, offRoute, stageOf, STAGES } from "./track-journey";

describe("track journey", () => {
  it("maps every parcel state to a stage and a next step in both languages", () => {
    for (const s of Object.keys(STATUS) as (keyof typeof STATUS)[]) {
      expect(stageOf(s)).toBeGreaterThanOrEqual(0);
      expect(stageOf(s)).toBeLessThan(STAGES.length);
      expect(nextStep(s, "en").length).toBeGreaterThan(5);
      expect(nextStep(s, "ur").length).toBeGreaterThan(5);
    }
  });
  it("orders the normal journey", () => {
    expect(stageOf("BOOKED")).toBe(0);
    expect(stageOf("IN_TRANSIT")).toBe(2);
    expect(stageOf("OUT_FOR_DELIVERY")).toBe(3);
    expect(stageOf("DELIVERED")).toBe(4);
  });
  it("marks stopped journeys", () => {
    expect(offRoute("CANCELLED")).toBe(true);
    expect(offRoute("OUT_FOR_DELIVERY")).toBe(false);
  });
});
