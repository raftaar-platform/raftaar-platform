import { describe, expect, it } from "vitest";
import { corridorProblem, nodeProblem } from "../src/network.js";

const base = {
  code: "ISB-OUT-07",
  type: "outlet",
  name: "G-9 Markaz Outlet",
  cityId: "c1",
  parent: { type: "city_hub", cityId: "c1" },
  phone: "+923001234567",
  lat: 33.7,
  lng: 73.03,
};

describe("network rules (T-144)", () => {
  it("accepts a good outlet", () => expect(nodeProblem(base)).toBeNull());
  it("checks code, name and type", () => {
    expect(nodeProblem({ ...base, code: "isb-out-7" })).toBe("code");
    expect(nodeProblem({ ...base, name: " a " })).toBe("name");
    expect(nodeProblem({ ...base, type: "kiosk" })).toBe("type");
  });
  it("puts outlets under a hub in the same city", () => {
    expect(nodeProblem({ ...base, parent: null })).toBe("parent_required");
    expect(nodeProblem({ ...base, parent: { type: "outlet", cityId: "c1" } })).toBe("parent_type");
    expect(nodeProblem({ ...base, parent: { type: "city_hub", cityId: "c2" } })).toBe(
      "parent_city",
    );
    expect(nodeProblem({ ...base, type: "city_hub", code: "ISB-HUB-02", parent: null })).toBeNull();
  });
  it("checks phone and location", () => {
    expect(nodeProblem({ ...base, phone: "0300" })).toBe("phone");
    expect(nodeProblem({ ...base, phone: null })).toBeNull();
    expect(nodeProblem({ ...base, lng: null })).toBe("location");
    expect(nodeProblem({ ...base, lat: 95 })).toBe("location");
    expect(nodeProblem({ ...base, lat: null, lng: null })).toBeNull();
  });
  it("checks corridors", () => {
    const c = { originType: "gateway", destinationType: "city_hub", sameNode: false, hours: 8 };
    expect(corridorProblem(c)).toBeNull();
    expect(corridorProblem({ ...c, sameNode: true })).toBe("same_node");
    expect(corridorProblem({ ...c, originType: "outlet" })).toBe("endpoint_type");
    expect(corridorProblem({ ...c, hours: 0 })).toBe("hours");
    expect(corridorProblem({ ...c, hours: 100 })).toBe("hours");
  });
});
