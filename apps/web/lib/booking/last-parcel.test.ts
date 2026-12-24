import { describe, expect, it } from "vitest";
import { lastParcelDefaults } from "./last-parcel";

describe("lastParcelDefaults (T-549)", () => {
  it("turns grams and paisa into form values", () => {
    expect(lastParcelDefaults({ weight_grams: 500, declared_value_minor: 250000 })).toEqual({
      weightKg: "0.5",
      declared: "2500",
    });
    expect(lastParcelDefaults({ weight_grams: 1200, declared_value_minor: 0 })).toEqual({
      weightKg: "1.2",
      declared: "",
    });
  });
});
