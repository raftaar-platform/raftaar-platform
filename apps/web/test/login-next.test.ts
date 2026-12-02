import { describe, expect, it } from "vitest";
import { safeSellerNext } from "../lib/login-next";

describe("login return address", () => {
  it("allows only seller pages", () => {
    expect(safeSellerNext("/seller/book")).toBe("/seller/book");
    expect(safeSellerNext("/seller")).toBe("/seller");
    expect(safeSellerNext("/admin")).toBe("");
    expect(safeSellerNext("//evil.test")).toBe("");
    expect(safeSellerNext("https://evil.test/seller")).toBe("");
    expect(safeSellerNext(null)).toBe("");
  });
});
