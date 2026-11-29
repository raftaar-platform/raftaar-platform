import { formatAwb, PARCEL_STATES } from "@raftaar/domain";
import { describe, expect, it } from "vitest";
import { checkAwb, normalizeAwbInput } from "../lib/awb-input";
import { STATUS } from "../lib/status";

describe("tracking box", () => {
  it("keeps only letters and digits, upper case, 14 at most", () => {
    expect(normalizeAwbInput(" repk-0000 000018 ")).toBe("REPK0000000018");
    expect(normalizeAwbInput("REPK00000000189999")).toHaveLength(14);
    expect(normalizeAwbInput("<script>")).toBe("SCRIPT");
  });

  it("accepts a real tracking number and explains the rest", () => {
    expect(checkAwb(formatAwb("PK", 1))).toEqual({ ok: true, awb: "REPK0000000018" });
    expect(checkAwb("")).toEqual({ ok: false, reason: "empty" });
    expect(checkAwb("REPK123")).toEqual({ ok: false, reason: "short" });
    expect(checkAwb("REPK0000000019")).toEqual({ ok: false, reason: "invalid" });
  });
});

describe("parcel status words", () => {
  it("every parcel state has English and Urdu words", () => {
    for (const s of PARCEL_STATES) {
      expect(STATUS[s].en.length, s).toBeGreaterThan(2);
      expect(STATUS[s].ur.length, s).toBeGreaterThan(2);
    }
  });
});
