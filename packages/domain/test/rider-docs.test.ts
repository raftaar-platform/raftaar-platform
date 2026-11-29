import { describe, expect, it } from "vitest";
import {
  checkRiderDocs,
  expiryReminder,
  REQUIRED_RIDER_DOCS,
  type RiderDoc,
  type RiderDocKind,
} from "../src/index.js";

const ok = (kind: RiderDocKind, expiresOn?: string): RiderDoc =>
  expiresOn ? { kind, status: "VERIFIED", expiresOn } : { kind, status: "VERIFIED" };
const TODAY = "2026-11-29";

describe("rider documents per vehicle (T-073)", () => {
  it("cyclists and walkers need CNIC and selfie only", () => {
    expect(REQUIRED_RIDER_DOCS.bicycle).toEqual(["cnic_front", "cnic_back", "selfie"]);
    expect(REQUIRED_RIDER_DOCS.on_foot).toEqual(REQUIRED_RIDER_DOCS.bicycle);
  });

  it("motor vehicles also need a licence and registration", () => {
    for (const v of ["motorcycle", "car", "van"] as const) {
      expect(REQUIRED_RIDER_DOCS[v]).toContain("driving_licence");
      expect(REQUIRED_RIDER_DOCS[v]).toContain("vehicle_registration");
    }
  });

  it("is complete only when every required document is verified and valid", () => {
    const docs = [ok("cnic_front", "2030-01-01"), ok("cnic_back"), ok("selfie")];
    expect(checkRiderDocs("bicycle", docs, TODAY).complete).toBe(true);
    const moto = checkRiderDocs("motorcycle", docs, TODAY);
    expect(moto.complete).toBe(false);
    expect(moto.missing).toEqual(["driving_licence", "vehicle_registration"]);
  });

  it("pending or rejected documents do not count", () => {
    const docs: RiderDoc[] = [
      { kind: "cnic_front", status: "PENDING", expiresOn: "2030-01-01" },
      { kind: "cnic_back", status: "REJECTED" },
      ok("selfie"),
    ];
    expect(checkRiderDocs("on_foot", docs, TODAY).missing).toEqual(["cnic_front", "cnic_back"]);
  });

  it("an expired document pauses the rider; the expiry day itself is still valid", () => {
    const base = [ok("cnic_back"), ok("selfie")];
    expect(
      checkRiderDocs("bicycle", [...base, ok("cnic_front", "2026-11-28")], TODAY).expired,
    ).toEqual(["cnic_front"]);
    expect(checkRiderDocs("bicycle", [...base, ok("cnic_front", TODAY)], TODAY).complete).toBe(
      true,
    );
  });

  it("reminds at 30 and 7 days, not before and not after expiry", () => {
    expect(expiryReminder("2027-01-15", TODAY)).toBeNull();
    expect(expiryReminder("2026-12-29", TODAY)).toBe(30);
    expect(expiryReminder("2026-12-06", TODAY)).toBe(7);
    expect(expiryReminder(TODAY, TODAY)).toBe(7);
    expect(expiryReminder("2026-11-28", TODAY)).toBeNull();
    expect(expiryReminder(undefined, TODAY)).toBeNull();
  });
});
