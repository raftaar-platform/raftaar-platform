import { describe, expect, it } from "vitest";
import { homeForRoles } from "../lib/home-route";

describe("start page per role", () => {
  it("sends each person to their own page", () => {
    expect(homeForRoles(["super_admin"], false)).toBe("/admin");
    expect(homeForRoles(["finance", "hub_staff"], false)).toBe("/admin");
    expect(homeForRoles(["counter_agent", "hub_staff"], false)).toBe("/counter");
    expect(homeForRoles(["hub_manager"], false)).toBe("/hub");
    expect(homeForRoles(["rider"], false)).toBe("/rider");
    expect(homeForRoles([], true)).toBe("/rider");
    expect(homeForRoles(["seller_owner"], false)).toBe("/seller");
    expect(homeForRoles([], false)).toBe("/seller");
  });
});
