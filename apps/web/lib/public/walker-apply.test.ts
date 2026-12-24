import { describe, expect, it } from "vitest";
import {
  cnicLast4,
  hoursFrom,
  hoursText,
  pinFrom,
  radiusFrom,
  radiusText,
  walkerErrorFrom,
  workDays,
  parseWalkerApplication,
} from "./walker-apply";

describe("walker application helpers", () => {
  it("cleans days, radius, hours and CNIC", () => {
    expect(workDays(["6", "1", "6", "9", "x"])).toEqual([1, 6]);
    expect(radiusFrom("1500")).toBe(1500);
    expect(radiusFrom("1200")).toBeNull();
    expect(hoursFrom("9", "21")).toEqual({ from: 9, to: 21 });
    expect(hoursFrom("21", "9")).toBeNull();
    expect(hoursFrom("0", "25")).toBeNull();
    expect(cnicLast4(" 1234 ")).toBe("1234");
    expect(cnicLast4("12a4")).toBeNull();
  });

  it("rounds the pin and refuses places outside Pakistan", () => {
    expect(pinFrom("", "")).toBeNull();
    expect(pinFrom("33.687912", "73.031456")).toEqual({ lat: 33.688, lng: 73.031 });
    expect(pinFrom("51.5", "-0.1")).toBe("bad");
    expect(pinFrom("33.6", "")).toBe("bad");
  });

  it("formats radius and hours", () => {
    expect(radiusText("en", 500)).toBe("500 m");
    expect(radiusText("ur", 1500)).toBe("1.5 کلومیٹر");
    expect(hoursText(9, 21)).toBe("9:00–21:00");
  });

  it("maps database errors and parses the application", () => {
    expect(walkerErrorFrom("BAD_RADIUS")).toBe("radius");
    expect(walkerErrorFrom("PHONE_IN_USE")).toBe("phone_in_use");
    expect(walkerErrorFrom("AREA_NOT_SERVED")).toBe("not_served");
    expect(walkerErrorFrom("boom")).toBe("failed");
    expect(parseWalkerApplication(null)).toBeNull();
    expect(
      parseWalkerApplication({
        status: "PENDING",
        city: "Islamabad",
        area: "G-9",
        radius_m: 1000,
        days: [1, 6],
        from_hour: 9,
        to_hour: 21,
      }),
    ).toMatchObject({ status: "PENDING", radiusM: 1000, days: [1, 6], fromHour: 9 });
  });
});
