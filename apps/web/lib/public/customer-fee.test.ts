import { describe, expect, it } from "vitest";
import { FEE_TEXT, feeErrorFrom } from "./customer-fee";

describe("home-pickup fee errors", () => {
  it("maps database errors to plain messages", () => {
    expect(feeErrorFrom("ALREADY_PAID")).toBe("already_paid");
    expect(feeErrorFrom("NOT_FOUND")).toBe("not_found");
    expect(feeErrorFrom("NOT_COLLECTABLE")).toBe("not_collectable");
    expect(feeErrorFrom("WALLET_DETAILS_REQUIRED")).toBe("wallet");
    expect(feeErrorFrom("dup", "23505")).toBe("wallet_used");
    expect(feeErrorFrom("NOT_STAFF_AT_THIS_NODE")).toBe("not_staff");
    expect(feeErrorFrom("boom")).toBe("failed");
  });
  it("has every message in both languages", () => {
    expect(Object.keys(FEE_TEXT.ur.errors).sort()).toEqual(Object.keys(FEE_TEXT.en.errors).sort());
  });
});
