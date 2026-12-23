import { describe, expect, it } from "vitest";
import {
  isBoardToken,
  parseBidResult,
  parseBoardView,
  pkLocalToIso,
  rupeesToMinor,
} from "./load-board";

describe("load board helpers", () => {
  it("checks tokens", () => {
    expect(isBoardToken("abcdefghijklmnopqrstuvwxyz012345")).toBe(true);
    expect(isBoardToken("short")).toBe(false);
    expect(isBoardToken("../../etc/passwd-aaaaaaaaaaaaaaaa")).toBe(false);
  });
  it("parses rupees", () => {
    expect(rupeesToMinor("24,000")).toBe(2400000);
    expect(rupeesToMinor("0")).toBeNull();
    expect(rupeesToMinor("12.5")).toBeNull();
    expect(rupeesToMinor("")).toBeNull();
  });
  it("reads Pakistan local time", () => {
    expect(pkLocalToIso("2026-12-24T10:00")).toBe("2026-12-24T05:00:00.000Z");
    expect(pkLocalToIso("tomorrow")).toBeNull();
  });
  it("keeps only known bid results", () => {
    expect(parseBidResult("eta")).toBe("eta");
    expect(parseBidResult("drop table")).toBe("invalid");
  });
  it("parses the board view", () => {
    expect(parseBoardView({ result: "invalid" })).toBeNull();
    const v = parseBoardView({
      result: "ok",
      operator: "Van Owner Ahmed",
      suspended_until: null,
      loads: [
        {
          id: "l1",
          from: "Islamabad",
          to: "Rawalpindi",
          crates: 3,
          pickup_after: "2026-12-24T05:00:00Z",
          arrive_by: "2026-12-24T15:00:00Z",
          bid_deadline: "2026-12-24T04:00:00Z",
          ceiling_minor: 3000000,
          my_bid: { price_minor: 2400000, arrive_eta: "2026-12-24T12:00:00Z", status: "SUBMITTED" },
        },
        null,
        { from: "x" },
      ],
    });
    expect(v?.loads).toHaveLength(1);
    expect(v?.loads[0]?.myBid?.priceMinor).toBe(2400000);
  });
});
