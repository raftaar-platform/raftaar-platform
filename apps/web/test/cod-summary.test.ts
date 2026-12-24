import { describe, expect, it } from "vitest";
import { parseCodSummary, signedRs } from "../lib/seller/cod-summary";

describe("COD summary", () => {
  it("reads the database answer and drops unknown rows", () => {
    const s = parseCodSummary({
      owed_minor: 191400,
      ready_minor: "121400",
      parcels: [
        { awb: "A", state: "RTO_DELIVERED", cod_minor: 150000, net_minor: -30000, stage: "ready" },
        { awb: "B", stage: "nonsense" },
      ],
      payouts: [
        { id: "p", amount_minor: 121400, status: "PAID", bank_transaction_id: "TXN-1", parcels: 3 },
        { id: "x", status: "??" },
      ],
    });
    expect(s.owedMinor).toBe(191_400);
    expect(s.readyMinor).toBe(121_400);
    expect(s.parcels).toHaveLength(1);
    expect(s.parcels[0]?.returned).toBe(true);
    expect(s.payouts).toHaveLength(1);
    expect(s.payouts[0]?.bankTxn).toBe("TXN-1");
    expect(parseCodSummary(null).parcels).toEqual([]);
  });

  it("shows what the seller owes with a minus sign", () => {
    const rs = (m: number) => `Rs ${m / 100}`;
    expect(signedRs(-30000, rs)).toBe("−Rs 300");
    expect(signedRs(70000, rs)).toBe("Rs 700");
  });
});
