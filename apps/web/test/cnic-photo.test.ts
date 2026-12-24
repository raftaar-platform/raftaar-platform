import { describe, expect, it } from "vitest";
import { checkCnicPhoto } from "../lib/admin/cnic-photo";

/** Minimal PNG header with the given size (enough for the size check). */
function png(w: number, h: number): Uint8Array {
  const b = new Uint8Array(33);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  const v = new DataView(b.buffer);
  v.setUint32(16, w);
  v.setUint32(20, h);
  return b;
}

/** Minimal JPEG: SOI, an APP0 segment, then a baseline SOF0 with the given size. */
function jpeg(w: number, h: number, sof = 0xc0): Uint8Array {
  const app0 = [0xff, 0xe0, 0x00, 0x04, 0x00, 0x00];
  const sofSeg = [
    0xff,
    sof,
    0x00,
    0x11,
    0x08,
    h >> 8,
    h & 255,
    w >> 8,
    w & 255,
    0x03,
    0,
    0,
    0,
    0,
    0,
    0,
  ];
  return new Uint8Array([0xff, 0xd8, ...app0, ...sofSeg, 0, 0, 0, 0, 0, 0]);
}

describe("CNIC photo check", () => {
  it("accepts card-shaped photos in either orientation", () => {
    expect(checkCnicPhoto(jpeg(1600, 1010))).toMatchObject({ ok: true, type: "image/jpeg" });
    expect(checkCnicPhoto(jpeg(1010, 1600))).toMatchObject({ ok: true });
    expect(checkCnicPhoto(png(1200, 900))).toMatchObject({ ok: true, type: "image/png" });
    expect(checkCnicPhoto(jpeg(2000, 1200, 0xc2))).toMatchObject({ ok: true });
  });

  it("refuses files that are not real JPEG or PNG images", () => {
    expect(checkCnicPhoto(new TextEncoder().encode("%PDF-1.7 fake"))).toEqual({
      ok: false,
      reason: "not_image",
    });
    expect(checkCnicPhoto(new Uint8Array([0xff, 0xd8, 0x00, 0x00]))).toEqual({
      ok: false,
      reason: "not_image",
    });
    expect(checkCnicPhoto(new Uint8Array())).toEqual({ ok: false, reason: "not_image" });
  });

  it("refuses pictures too small to read", () => {
    expect(checkCnicPhoto(jpeg(640, 400))).toEqual({ ok: false, reason: "too_small" });
  });

  it("refuses square, portrait-phone and panorama shapes", () => {
    expect(checkCnicPhoto(png(1000, 1000))).toEqual({ ok: false, reason: "wrong_shape" });
    expect(checkCnicPhoto(jpeg(1080, 2340))).toEqual({ ok: false, reason: "wrong_shape" });
    expect(checkCnicPhoto(jpeg(3000, 1000))).toEqual({ ok: false, reason: "wrong_shape" });
  });
});
