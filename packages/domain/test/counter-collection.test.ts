import { describe, expect, it } from "vitest";
import { transition } from "../src/parcel-state.js";

const counter = (
  over: Partial<{ codeVerified: boolean; receiverName: string; nodeId: string }> = {},
) => ({
  photoId: "photo-1",
  verification: {
    method: "COUNTER_OTP" as const,
    codeVerified: true,
    receiverName: "Ahmed",
    nodeId: "node-1",
    ...over,
  },
});

describe("counter collection (T-138, ADR 0024)", () => {
  it("lets a waiting parcel be collected at the hub with the code", () => {
    expect(transition("DEST_HUB", "DELIVERED", { attemptsMade: 0, proof: counter() })).toEqual({
      ok: true,
      to: "DELIVERED",
    });
  });
  it("needs the code, a name and a photo", () => {
    expect(
      transition("DEST_HUB", "DELIVERED", {
        attemptsMade: 0,
        proof: counter({ codeVerified: false }),
      }).ok,
    ).toBe(false);
    expect(
      transition("DEST_HUB", "DELIVERED", {
        attemptsMade: 0,
        proof: counter({ receiverName: " " }),
      }).ok,
    ).toBe(false);
    expect(
      transition("DEST_HUB", "DELIVERED", { attemptsMade: 0, proof: { ...counter(), photoId: "" } })
        .ok,
    ).toBe(false);
    expect(transition("DEST_HUB", "DELIVERED", { attemptsMade: 0 }).ok).toBe(false);
  });
  it("cannot mix door and counter proof", () => {
    expect(
      transition("OUT_FOR_DELIVERY", "DELIVERED", { attemptsMade: 1, proof: counter() }).ok,
    ).toBe(false);
    expect(
      transition("DEST_HUB", "DELIVERED", {
        attemptsMade: 0,
        proof: {
          photoId: "photo-1",
          gps: { lat: 33.6, lng: 73, accuracyM: 10 },
          verification: { method: "EMAIL_OTP", otpVerified: true },
        },
      }).ok,
    ).toBe(false);
  });
  it("still needs GPS for a door delivery", () => {
    expect(
      transition("OUT_FOR_DELIVERY", "DELIVERED", {
        attemptsMade: 1,
        proof: { photoId: "photo-1", verification: { method: "EMAIL_OTP", otpVerified: true } },
      }).ok,
    ).toBe(false);
  });
});
