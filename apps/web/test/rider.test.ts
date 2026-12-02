import { describe, expect, it } from "vitest";
import { deliverErrorFrom, gpsOk, imageType, isFailReason, mapsLink, parseRun } from "../lib/rider";

describe("rider", () => {
  it("reads the run defensively", () => {
    const [p, ...rest] = parseRun([
      {
        awb: "REPK0000000018",
        parcel: "p1",
        name: "Ahmed",
        cod_minor: "350000",
        attempt: 2,
        has_email: true,
      },
      { awb: "bad" },
    ]);
    expect(rest).toHaveLength(0);
    expect(p?.codMinor).toBe(350_000);
    expect(p?.hasEmail).toBe(true);
    expect(p?.hubCallOk).toBe(false);
  });

  it("accepts only JPEG or PNG photos", () => {
    expect(imageType(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(imageType(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]))).toBe(
      "image/png",
    );
    expect(imageType(new Uint8Array([0x25, 0x50, 0x44, 0x46]))).toBeNull();
  });

  it("uses the same GPS limit as the database (100 m)", () => {
    expect(gpsOk({ lat: 33.7, lng: 73.05, accuracy: 100 })).toBe(true);
    expect(gpsOk({ lat: 33.7, lng: 73.05, accuracy: 101 })).toBe(false);
    expect(gpsOk(null)).toBe(false);
  });

  it("maps refusals and builds a maps link", () => {
    expect(deliverErrorFrom("HUB_CALL_REQUIRED")).toBe("hub_call");
    expect(deliverErrorFrom("NOT_OUT_FOR_DELIVERY")).toBe("not_yours");
    expect(isFailReason("buyer_refused")).toBe(true);
    expect(isFailReason("lazy")).toBe(false);
    expect(mapsLink("House 1", "Islamabad")).toContain("House%201%2C%20Islamabad");
  });
});
