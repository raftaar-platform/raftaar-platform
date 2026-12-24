import { describe, expect, it } from "vitest";
import { isUuid, pkTime, rs } from "./format";

describe("shared format", () => {
  it("formats rupees from paisa", () => {
    expect(rs(123456)).toBe("Rs 1,235");
    expect(rs(0)).toBe("Rs 0");
  });
  it("checks ids", () => {
    expect(isUuid("6f1b2c3d-1111-2222-3333-444455556666")).toBe(true);
    expect(isUuid("1; drop table")).toBe(false);
    expect(isUuid(7)).toBe(false);
  });
  it("shows Pakistan time", () => {
    expect(pkTime("2026-12-24T05:30:00Z")).toBe("24 Dec, 10:30");
    expect(pkTime("nope")).toBe("");
  });
});
