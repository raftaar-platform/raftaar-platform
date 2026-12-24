import { describe, expect, it } from "vitest";
import { crateError, needsAttention, normalSeal, parseReceive } from "./crates";

describe("crateError", () => {
  it("maps database refusals", () => {
    expect(crateError("PARCEL_NOT_IN_THIS_HUB: REPK1 is BOOKED")).toBe("not_in_hub");
    expect(crateError("PARCEL_ALREADY_IN_A_CRATE: REPK1")).toBe("already_crated");
    expect(crateError("CRATE_SEALED: crate contents cannot change")).toBe("sealed");
    expect(crateError("CRATE_EMPTY")).toBe("empty");
    expect(crateError("NOT_STAFF_AT_THIS_NODE")).toBe("not_staff");
    expect(crateError(undefined)).toBe("failed");
  });
});

describe("normalSeal", () => {
  it("cleans and checks seal numbers", () => {
    expect(normalSeal(" sl-0042 ")).toBe("SL-0042");
    expect(normalSeal("ab 12 34")).toBe("AB1234");
    expect(normalSeal("ab")).toBeNull();
    expect(normalSeal("bad#seal")).toBeNull();
  });
});

describe("parseReceive", () => {
  it("reads the arrival summary and flags problems", () => {
    const r = parseReceive({
      crate: "CR-ISB-000001",
      seal_intact: true,
      expected: 3,
      received: 2,
      missing: ["REPK2"],
      extra: [],
    });
    expect(r?.received).toBe(2);
    expect(r && needsAttention(r)).toBe(true);
    const ok = parseReceive({
      crate: "CR-1",
      seal_intact: true,
      expected: 1,
      received: 1,
      missing: [],
      extra: [],
    });
    expect(ok && needsAttention(ok)).toBe(false);
    expect(parseReceive(null)).toBeNull();
  });
});
