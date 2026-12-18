import { describe, expect, it } from "vitest";
import { LOCAL, quoteLocal, roadDistanceM } from "../src/local-delivery.js";

const shop = { lat: 33.7, lng: 73.05 };
// about 1 km of latitude is 0.008993 degrees
const north = (km: number) => ({ lat: shop.lat + km * 0.008993, lng: shop.lng });

describe("on-demand local delivery (T-148)", () => {
  it("uses the road factor", () => {
    expect(roadDistanceM(shop, north(1))).toBeGreaterThan(1290);
    expect(roadDistanceM(shop, north(1))).toBeLessThan(1310);
  });
  it("charges Rs 150 up to 3 km and Rs 30 per started km after", () => {
    const q1 = quoteLocal(shop, north(2)); // ~2.6 km road
    expect(q1.ok && q1.fee.amountMinor).toBe(15000);
    const q2 = quoteLocal(shop, north(4)); // ~5.2 km road -> 3 extra km
    expect(q2.ok && q2.fee.amountMinor).toBe(15000 + 3 * 3000);
    expect(q2.ok && q2.riderEarning.amountMinor).toBe(Math.round((15000 + 9000) * 0.8));
  });
  it("refuses too far and too close", () => {
    expect(quoteLocal(shop, north(12))).toEqual({ ok: false, code: "TOO_FAR" });
    expect(quoteLocal(shop, shop)).toEqual({ ok: false, code: "TOO_CLOSE" });
    expect(LOCAL.offerSeconds).toBe(45);
  });
});
