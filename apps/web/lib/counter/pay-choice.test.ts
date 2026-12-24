import { describe, expect, it } from "vitest";
import { PAY_CHOICES, WALLET_LABEL, needsRef, payFields } from "./counter-booking";

describe("one-step counter payment (T-551)", () => {
  it("offers cash first, then each wallet", () => {
    expect(PAY_CHOICES).toEqual(["cash", "jazzcash", "easypaisa"]);
    expect(WALLET_LABEL.jazzcash).toBe("JazzCash");
  });
  it("maps a choice to the fields the existing action reads", () => {
    expect(payFields("cash")).toEqual({ method: "cash", provider: null });
    expect(payFields("easypaisa")).toEqual({ method: "wallet", provider: "easypaisa" });
  });
  it("asks for a transaction ID only for wallets", () => {
    expect(needsRef("cash")).toBe(false);
    expect(needsRef("jazzcash")).toBe(true);
  });
});
