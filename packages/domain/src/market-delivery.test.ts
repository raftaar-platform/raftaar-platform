import { describe, expect, it } from "vitest";
import { marketExpectedDay, pakistanNow } from "./market-delivery";

describe("marketExpectedDay", () => {
  // 2026-12-24 is a Thursday; 2026-12-27 a Sunday.
  it("same city before cut-off: next working day", () => {
    expect(marketExpectedDay("2026-12-24", 10, true)).toBe("2026-12-25");
  });
  it("same city after cut-off: dispatch tomorrow, arrive the day after", () => {
    expect(marketExpectedDay("2026-12-24", 15, true)).toBe("2026-12-26");
  });
  it("other city adds 3 working days and skips Sunday", () => {
    expect(marketExpectedDay("2026-12-24", 10, false)).toBe("2026-12-28");
  });
  it("ordered on Sunday dispatches Monday", () => {
    expect(marketExpectedDay("2026-12-27", 9, true)).toBe("2026-12-29");
  });
});

describe("pakistanNow", () => {
  it("is UTC+5", () => {
    expect(pakistanNow(new Date("2026-12-24T20:30:00Z"))).toEqual({ today: "2026-12-25", hour: 1 });
  });
});
