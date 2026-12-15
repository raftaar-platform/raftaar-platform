import { formatAwb } from "@raftaar/domain";
import { describe, expect, it } from "vitest";
import { appendScan, awbFromScan } from "./camera-scan";

const AWB = formatAwb("PK", 1);

describe("awbFromScan", () => {
  it("reads the Code 128 text", () => {
    expect(awbFromScan(AWB)).toBe(AWB);
    expect(awbFromScan(` ${AWB.toLowerCase()} `)).toBe(AWB);
  });
  it("reads the QR link", () => {
    expect(awbFromScan(`https://raftaarexpress.pk/track?awb=${AWB}`)).toBe(AWB);
  });
  it("rejects other codes and wrong check digits", () => {
    expect(awbFromScan("https://example.com/hello")).toBeNull();
    expect(awbFromScan("8964000123456")).toBeNull();
    expect(awbFromScan(`${AWB.slice(0, -1)}${(Number(AWB.slice(-1)) + 1) % 10}`)).toBeNull();
  });
});

describe("appendScan", () => {
  it("adds new numbers once", () => {
    expect(appendScan("", AWB)).toBe(AWB);
    expect(appendScan(`${AWB}\n`, AWB)).toBe(`${AWB}\n`);
    expect(appendScan("REPK0000000026", AWB)).toBe(`REPK0000000026\n${AWB}`);
  });
});
