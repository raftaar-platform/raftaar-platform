import { describe, expect, it } from "vitest";
import { parseBookings, pickupDates, sendErrorFrom } from "./customer-pickup";
import { SEND_TEXT } from "./customer-pickup-text";

describe("home pickup for customers", () => {
  it("maps database errors", () => {
    expect(sendErrorFrom("TOO_MANY_OPEN_BOOKINGS")).toBe("too_many");
    expect(sendErrorFrom("SAME_DAY_CUTOFF")).toBe("cutoff");
    expect(sendErrorFrom("BAD_DATE")).toBe("date");
    expect(sendErrorFrom("PICKUP_ADDRESS_REQUIRED")).toBe("pickup_address");
    expect(sendErrorFrom("AREA_NOT_SERVED")).toBe("area");
    expect(sendErrorFrom("nope")).toBe("failed");
  });
  it("offers today only before noon in Pakistan", () => {
    // 06:00 UTC = 11:00 PKT: today allowed
    expect(pickupDates(new Date("2026-12-07T06:00:00Z"))[0]).toBe("2026-12-07");
    // 08:00 UTC = 13:00 PKT: starts tomorrow, still 7 days ahead max
    const late = pickupDates(new Date("2026-12-07T08:00:00Z"));
    expect(late[0]).toBe("2026-12-08");
    expect(late.at(-1)).toBe("2026-12-14");
    // 20:00 UTC = 01:00 PKT next day
    expect(pickupDates(new Date("2026-12-07T20:00:00Z"))[0]).toBe("2026-12-08");
  });
  it("reads bookings safely", () => {
    const b = parseBookings([
      { awb: "REPK0000000018", state: "BOOKED", total_minor: 35000, paid: false },
      null,
      { x: 1 },
    ]);
    expect(b).toHaveLength(1);
    expect(b[0]?.totalMinor).toBe(35000);
    expect(parseBookings("bad")).toEqual([]);
  });
  it("has every message in both languages", () => {
    expect(Object.keys(SEND_TEXT.ur.errors).sort()).toEqual(
      Object.keys(SEND_TEXT.en.errors).sort(),
    );
  });
});
