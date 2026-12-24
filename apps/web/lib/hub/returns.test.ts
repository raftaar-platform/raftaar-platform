import { describe, expect, it } from "vitest";
import { groupBySeller, parseReturns, returnError } from "./returns";

const now = new Date("2026-12-15T12:00:00Z");

describe("returns helpers", () => {
  it("parses rows with SLA", () => {
    const rows = parseReturns(
      [
        {
          awb: "A",
          seller_id: "s1",
          seller: "Shop 1",
          reason: "REFUSED",
          started_at: "2026-12-13T10:00:00Z",
          batch: null,
        },
        {
          awb: "B",
          seller_id: "s2",
          seller: "Shop 2",
          reason: null,
          started_at: "2026-12-15T10:00:00Z",
          batch: "RT-1",
        },
      ],
      now,
    );
    expect(rows[0]?.sla.status).toBe("overdue");
    expect(rows[1]?.sla.status).toBe("ok");
  });
  it("groups by seller, oldest first", () => {
    const rows = parseReturns(
      [
        { awb: "B", seller_id: "s2", seller: "Shop 2", started_at: "2026-12-15T10:00:00Z" },
        {
          awb: "A",
          seller_id: "s1",
          seller: "Shop 1",
          started_at: "2026-12-14T10:00:00Z",
          batch: "RT-1",
        },
        { awb: "C", seller_id: "s1", seller: "Shop 1", started_at: "2026-12-15T11:00:00Z" },
      ],
      now,
    );
    const g = groupBySeller(rows);
    expect(g.map((x) => x.seller)).toEqual(["Shop 1", "Shop 2"]);
    expect(g[0]?.unbatched).toBe(1);
  });
  it("maps errors", () => {
    expect(returnError("NOT_RETURNABLE:DELIVERED")).toBe("not_returnable");
    expect(returnError("NOTHING_TO_BATCH")).toBe("nothing");
    expect(returnError(null)).toBe("failed");
  });
});
