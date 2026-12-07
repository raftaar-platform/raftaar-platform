import { describe, expect, it } from "vitest";
import {
  APPLY_TEXT,
  applyErrorFrom,
  needsExpiry,
  needsUpload,
  parseApplication,
  sniffDoc,
} from "./rider-apply";

describe("rider application", () => {
  it("maps database errors", () => {
    expect(applyErrorFrom("PHONE_IN_USE")).toBe("phone_in_use");
    expect(applyErrorFrom("PHONE_REQUIRED")).toBe("phone");
    expect(applyErrorFrom("EXPIRY_REQUIRED: cnic_front")).toBe("expiry");
    expect(applyErrorFrom("RIDERS_ONLY")).toBe("signin");
    expect(applyErrorFrom("?")).toBe("failed");
  });
  it("checks file bytes, not names", () => {
    expect(sniffDoc(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(sniffDoc(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe(
      "image/png",
    );
    expect(sniffDoc(new Uint8Array([0x25, 0x50, 0x44, 0x46]))).toBe("application/pdf");
    expect(sniffDoc(new Uint8Array([0x4d, 0x5a]))).toBeNull();
  });
  it("knows which documents need an expiry and an upload", () => {
    expect(needsExpiry("cnic_front")).toBe(true);
    expect(needsExpiry("selfie")).toBe(false);
    expect(needsUpload({ kind: "selfie", status: null, reason: null })).toBe(true);
    expect(needsUpload({ kind: "selfie", status: "REJECTED", reason: "blurry" })).toBe(true);
    expect(needsUpload({ kind: "selfie", status: "PENDING", reason: null })).toBe(false);
  });
  it("reads the application safely", () => {
    expect(parseApplication(null)).toBeNull();
    const a = parseApplication({
      vehicle: "bicycle",
      active: false,
      city: "Islamabad",
      documents: [{ kind: "selfie", status: "VERIFIED" }, { kind: "x" }],
    });
    expect(a?.documents).toHaveLength(1);
    expect(a?.documents[0]?.status).toBe("VERIFIED");
  });
  it("has every message in both languages", () => {
    expect(Object.keys(APPLY_TEXT.ur.errors).sort()).toEqual(
      Object.keys(APPLY_TEXT.en.errors).sort(),
    );
    expect(Object.keys(APPLY_TEXT.ur.docs).sort()).toEqual(Object.keys(APPLY_TEXT.en.docs).sort());
  });
});
