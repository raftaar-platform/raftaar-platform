import { describe, expect, it } from "vitest";
import { cleanLast4, cleanTxn, parseQueue, parseSellerPayouts, payErrorFrom } from "./payouts";

describe("payouts", () => {
  it("reads the seller list and drops unknown states", () => {
    const r = parseSellerPayouts([
      {
        id: "p1",
        amount_minor: 227000,
        status: "PAID",
        due_by: "2026-12-17",
        paid_at: "2026-12-17",
        txn: "TXN-1",
        from_last4: "4417",
        to_last4: "9911",
        slip_path: "p1/photo-1.jpg",
      },
      { id: "p2", amount_minor: 1, status: "CANCELLED" },
    ]);
    expect(r).toHaveLength(1);
    expect(r[0]?.fromLast4).toBe("4417");
    expect(parseSellerPayouts(null)).toEqual([]);
  });
  it("reads the finance queue", () => {
    const q = parseQueue([
      {
        id: "p1",
        seller: "Shop",
        amount_minor: 50000,
        status: "APPROVED",
        due_by: "x",
        overdue: true,
        items: 2,
        account: { method: "BANK", title: "Ahmed", bank: "HBL", last4: "9911", verified: true },
        approved_by_me: true,
      },
    ]);
    expect(q[0]?.account?.last4).toBe("9911");
    expect(q[0]?.approvedByMe).toBe(true);
  });
  it("cleans inputs and errors", () => {
    expect(cleanTxn(" txn-55 ")).toBe("TXN-55");
    expect(cleanTxn("x")).toBeNull();
    expect(cleanLast4("44a7")).toBe("44A7");
    expect(cleanLast4("44")).toBeNull();
    expect(payErrorFrom("MAKER_CHECKER: approver")).toBe("maker_checker");
    expect(payErrorFrom("SLIP_PHOTO_MISSING")).toBe("photo");
    expect(payErrorFrom("??")).toBe("failed");
  });
});
