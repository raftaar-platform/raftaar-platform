import { describe, expect, it } from "vitest";
import { afterNoShow, pickWinner } from "./load-board.js";

const bid = (
  id: string,
  priceMinor: number,
  arriveEta: number,
  updatedAt = 0,
  eligible = true,
) => ({
  id,
  priceMinor,
  arriveEta,
  updatedAt,
  eligible,
});

describe("load board", () => {
  it("lowest fare wins", () => {
    expect(pickWinner([bid("a", 2600000, 1), bid("b", 2400000, 9)])?.id).toBe("b");
  });
  it("tie goes to earlier arrival, then earlier bid", () => {
    expect(pickWinner([bid("a", 2400000, 9), bid("b", 2400000, 5)])?.id).toBe("b");
    expect(pickWinner([bid("a", 2400000, 5, 2), bid("b", 2400000, 5, 1)])?.id).toBe("b");
  });
  it("ignores ineligible carriers and empty boards", () => {
    expect(pickWinner([bid("a", 100, 1, 0, false), bid("b", 2400000, 5)])?.id).toBe("b");
    expect(pickWinner([bid("a", 100, 1, 0, false)])).toBeNull();
    expect(pickWinner([])).toBeNull();
  });
  it("two no-shows suspend", () => {
    expect(afterNoShow(0)).toEqual({ noShows: 1, suspended: false });
    expect(afterNoShow(1)).toEqual({ noShows: 2, suspended: true });
  });
});
