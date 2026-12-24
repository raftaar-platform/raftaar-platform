import { describe, expect, it } from "vitest";
import { challengeState, earnedBadges, weekStart, weeklyStreak } from "./reward-badges";

const base = { deliveredTotal: 0, delivered7d: 0, rto7d: 0, ratingAverage: null, streakWeeks: 0 };

describe("earnedBadges", () => {
  it("gives the biggest delivery milestone only", () => {
    expect(earnedBadges({ ...base, deliveredTotal: 9 }, "seller")).toEqual([]);
    expect(earnedBadges({ ...base, deliveredTotal: 10 }, "seller")).toEqual(["FIRST_10"]);
    expect(earnedBadges({ ...base, deliveredTotal: 150 }, "rider")).toEqual(["CENTURY"]);
    expect(earnedBadges({ ...base, deliveredTotal: 1000 }, "rider")).toEqual(["THOUSAND"]);
  });
  it("clean week is for sellers with 5+ delivered and no returns", () => {
    expect(earnedBadges({ ...base, delivered7d: 5 }, "seller")).toEqual(["CLEAN_WEEK"]);
    expect(earnedBadges({ ...base, delivered7d: 5, rto7d: 1 }, "seller")).toEqual([]);
    expect(earnedBadges({ ...base, delivered7d: 5 }, "rider")).toEqual([]);
  });
  it("top rated is for riders at 4.8 or more", () => {
    expect(earnedBadges({ ...base, ratingAverage: 4.8 }, "rider")).toEqual(["TOP_RATED"]);
    expect(earnedBadges({ ...base, ratingAverage: 4.79 }, "rider")).toEqual([]);
    expect(earnedBadges({ ...base, ratingAverage: 5 }, "seller")).toEqual([]);
  });
  it("streak badges", () => {
    expect(earnedBadges({ ...base, streakWeeks: 4 }, "seller")).toEqual(["STREAK_4"]);
    expect(earnedBadges({ ...base, streakWeeks: 12 }, "seller")).toEqual(["STREAK_12"]);
  });
});

describe("weeklyStreak", () => {
  it("weeks start on Monday", () => {
    expect(weekStart("2026-12-24")).toBe("2026-12-21"); // Thursday
    expect(weekStart("2026-12-21")).toBe("2026-12-21"); // Monday
    expect(weekStart("2026-12-27")).toBe("2026-12-21"); // Sunday
  });
  it("counts back from this week", () => {
    const m = new Map([
      ["2026-12-21", 2],
      ["2026-12-14", 1],
      ["2026-12-07", 3],
      ["2026-11-23", 5],
    ]);
    expect(weeklyStreak(m, "2026-12-24", 1)).toBe(3);
  });
  it("this week not reached yet keeps the streak from last week", () => {
    expect(weeklyStreak({ "2026-12-14": 6, "2026-12-07": 5 }, "2026-12-22", 5)).toBe(2);
    expect(weeklyStreak({ "2026-12-21": 3, "2026-12-14": 6 }, "2026-12-22", 5)).toBe(1);
    expect(weeklyStreak({}, "2026-12-22", 1)).toBe(0);
  });
});

describe("challengeState", () => {
  const c = { target: 50, startsOn: "2027-01-01", endsOn: "2027-01-31" };
  it("upcoming, open, done, missed", () => {
    expect(challengeState(c, 0, "2026-12-31")).toBe("UPCOMING");
    expect(challengeState(c, 10, "2027-01-15")).toBe("OPEN");
    expect(challengeState(c, 50, "2027-01-15")).toBe("DONE");
    expect(challengeState(c, 49, "2027-02-01")).toBe("MISSED");
  });
});
