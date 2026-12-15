import { describe, expect, it } from "vitest";
import { driverPhone, manifestError, normalVehicle } from "./manifests";

describe("manifestError", () => {
  it("maps database refusals", () => {
    expect(manifestError("CRATE_NOT_SEALED")).toBe("not_sealed");
    expect(manifestError("CRATE_WRONG_CORRIDOR")).toBe("wrong_corridor");
    expect(
      manifestError('duplicate key value violates unique constraint "manifest_crates_crate_key"'),
    ).toBe("already_on");
    expect(manifestError("MANIFEST_LOCKED: nothing can be added")).toBe("locked");
    expect(manifestError("MANIFEST_ALREADY_LOCKED")).toBe("locked");
    expect(manifestError("MANIFEST_EMPTY")).toBe("empty");
    expect(manifestError("CORRIDOR_NOT_FOUND")).toBe("corridor");
    expect(manifestError(null)).toBe("failed");
  });
});

describe("normalVehicle", () => {
  it("cleans vehicle numbers", () => {
    expect(normalVehicle("  lez  1234 ")).toBe("LEZ 1234");
    expect(normalVehicle("ab")).toBeNull();
  });
});

describe("driverPhone", () => {
  it("accepts Pakistani mobiles and leaves blank optional", () => {
    expect(driverPhone("0300-1234567")).toBe("+923001234567");
    expect(driverPhone("+923001234567")).toBe("+923001234567");
    expect(driverPhone("923001234567")).toBe("+923001234567");
    expect(driverPhone("")).toBeNull();
    expect(driverPhone("12345")).toBe(false);
  });
});
