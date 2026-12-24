import { describe, expect, it } from "vitest";
import { countUp, goalProgress } from "./delivery-goal";

describe("goalProgress", () => {
  it("starts at zero towards 1,000", () => {
    expect(goalProgress(null)).toEqual({ delivered: 0, goal: 1000, percent: 0 });
    expect(goalProgress(-5).delivered).toBe(0);
  });
  it("tracks progress to the first 1,000", () => {
    expect(goalProgress(250)).toEqual({ delivered: 250, goal: 1000, percent: 25 });
  });
  it("moves the goal to the next thousand once passed", () => {
    expect(goalProgress(1000).goal).toBe(2000);
    expect(goalProgress(1450)).toEqual({ delivered: 1450, goal: 2000, percent: 72 });
  });
});

describe("countUp", () => {
  it("runs from 0 to the target", () => {
    expect(countUp(1000, 0)).toBe(0);
    expect(countUp(1000, 1)).toBe(1000);
    expect(countUp(1000, 2)).toBe(1000);
    expect(countUp(1000, 0.5)).toBeGreaterThan(500);
  });
});
