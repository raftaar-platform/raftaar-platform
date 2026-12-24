import { describe, expect, it } from "vitest";
import { isJoinKind, JOIN_KINDS, JOIN_TEXT } from "./join-text";

describe("join pages", () => {
  it("knows only rider, outlet and hub", () => {
    expect(JOIN_KINDS).toEqual(["rider", "outlet", "hub"]);
    expect(isJoinKind("rider")).toBe(true);
    expect(isJoinKind("seller")).toBe(false);
  });
  it("shows the approved terms in both languages", () => {
    expect(JOIN_TEXT.en.kinds.rider.earn[0]).toContain("Rs 80");
    expect(JOIN_TEXT.ur.kinds.rider.earn[0]).toContain("80 روپے");
    expect(JOIN_TEXT.en.kinds.outlet.earn[0]).toContain("12%");
    expect(JOIN_TEXT.en.kinds.hub.earn[0]).toContain("Rs 15");
    for (const k of JOIN_KINDS) {
      expect(JOIN_TEXT.ur.kinds[k].earn).toHaveLength(JOIN_TEXT.en.kinds[k].earn.length);
      expect(JOIN_TEXT.ur.kinds[k].how).toHaveLength(JOIN_TEXT.en.kinds[k].how.length);
    }
  });
});
