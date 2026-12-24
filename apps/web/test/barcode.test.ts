import { describe, expect, it } from "vitest";
import { code128Path, code128Values, code128Widths, qrPath } from "../lib/shared/barcode";

describe("Code 128", () => {
  it("uses set B for letters and set C for the digit tail of an AWB", () => {
    const v = code128Values("REPK0123456789");
    // start B, R E P K, code C, 01 23 45 67 89, check, stop
    expect(v.slice(0, 6)).toEqual([104, 50, 37, 48, 43, 99]);
    expect(v.slice(6, 11)).toEqual([1, 23, 45, 67, 89]);
    expect(v.at(-1)).toBe(106);
    const sum = v.slice(0, -2).reduce((s, x, i) => s + x * Math.max(i, 1), 0);
    expect(v.at(-2)).toBe(sum % 103);
  });

  it("weights the checksum by position (start counts once)", () => {
    expect(code128Values("PJJ123C").at(-2)).toBe(
      (104 + 48 + 42 * 2 + 42 * 3 + 17 * 4 + 18 * 5 + 19 * 6 + 35 * 7) % 103,
    );
  });

  it("every data symbol has an even number of bar modules (the standard's parity rule)", () => {
    const ascii = Array.from({ length: 95 }, (_, i) => String.fromCharCode(i + 32)).join("");
    for (const text of [ascii.slice(0, 48) + "x", ascii.slice(48)]) {
      const widths = code128Widths(text);
      for (let i = 0; i + 6 <= widths.length - 7; i += 6) {
        const bars = (widths[i] ?? 0) + (widths[i + 2] ?? 0) + (widths[i + 4] ?? 0);
        expect(bars % 2).toBe(0);
      }
    }
  });

  it("every symbol is 11 modules wide and the stop is 13", () => {
    const w = code128Widths("REPK0123456789");
    const symbols = code128Values("REPK0123456789").length;
    expect(w.reduce((a, b) => a + b, 0)).toBe((symbols - 1) * 11 + 13);
    expect(code128Path("REPK0123456789").modules).toBe((symbols - 1) * 11 + 13 + 20);
  });

  it("uses start C for all-digit text and refuses non-ASCII", () => {
    expect(code128Values("12345678")[0]).toBe(105);
    expect(() => code128Values("پارسل")).toThrow();
  });
});

describe("QR", () => {
  it("draws a square symbol with a quiet zone", () => {
    const q = qrPath("https://raftaarexpress.pk/track?awb=REPK0123456789");
    expect(q.size).toBeGreaterThanOrEqual(21 + 8);
    expect(q.d.length).toBeGreaterThan(100);
  });
});
