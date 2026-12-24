import { describe, expect, it } from "vitest";
import { manualKg, parseScaleLine, splitLines, TEST_LABEL } from "../lib/counter/counter-device";
import { safeDeviceNext } from "../lib/staff/staff-device";

describe("counter scale", () => {
  it("reads common scale formats", () => {
    expect(parseScaleLine("ST,GS,+  1.250kg")).toEqual({ grams: 1250, stable: true });
    expect(parseScaleLine("US,NT,+0001.25 kg")).toEqual({ grams: 1250, stable: false });
    expect(parseScaleLine("  850 g")).toEqual({ grams: 850, stable: true });
    expect(parseScaleLine("W: 1,2 KG")?.grams).toBe(1200);
    expect(parseScaleLine("2.5 lb")?.grams).toBe(1134);
  });

  it("ignores noise, negatives and overweight", () => {
    expect(parseScaleLine("")).toBeNull();
    expect(parseScaleLine("ST,GS,-  0.120kg")).toBeNull();
    expect(parseScaleLine("0.000 kg")).toBeNull();
    expect(parseScaleLine("150 kg")).toBeNull();
    expect(parseScaleLine("hello")).toBeNull();
  });

  it("splits serial chunks into lines and keeps the tail", () => {
    expect(splitLines("1.0kg\r\n2.0kg\r\n3.")).toEqual({ lines: ["1.0kg", "2.0kg"], rest: "3." });
    expect(splitLines("abc")).toEqual({ lines: [], rest: "abc" });
  });

  it("checks typed weight like booking does", () => {
    expect(manualKg("1.25")).toBe(1250);
    expect(manualKg("0")).toBeNull();
    expect(manualKg("101")).toBeNull();
    expect(manualKg("abc")).toBeNull();
  });

  it("test label is obviously fake and counter is a staff page", () => {
    expect(TEST_LABEL.sellerName).toContain("DO NOT SHIP");
    expect(TEST_LABEL.codMinor).toBe(0);
    expect(safeDeviceNext("/counter")).toBe("/counter");
  });
});
