import { describe, expect, it } from "vitest";
import {
  cleanWalletRef,
  counterErrorFrom,
  parseReceipt,
  receiptLabel,
} from "../lib/counter/counter-booking";

describe("counter booking", () => {
  it("cleans wallet transaction IDs", () => {
    expect(cleanWalletRef(" tx-12345678 ")).toBe("TX-12345678");
    expect(cleanWalletRef("123")).toBeNull();
    expect(cleanWalletRef("abc def 123")).toBeNull();
  });

  it("maps database errors", () => {
    expect(counterErrorFrom("duplicate key", "23505")).toBe("wallet_used");
    expect(counterErrorFrom("WALLET_DETAILS_REQUIRED")).toBe("wallet");
    expect(counterErrorFrom("NOT_STAFF_AT_THIS_NODE")).toBe("not_staff");
    expect(counterErrorFrom("SENDER_REQUIRED")).toBe("sender");
    expect(counterErrorFrom("x")).toBe("failed");
  });

  it("reads a receipt and splits tax", () => {
    const r = parseReceipt({
      receipt_no: 12,
      paid_at: "2026-12-02T10:00:00Z",
      method: "wallet",
      wallet_provider: "jazzcash",
      wallet_ref: "TX-12345678",
      awb: "REPK0000000018",
      weight_g: 800,
      total_minor: 40600,
      quote: { tax_minor: 5600 },
    });
    expect(r?.deliveryMinor).toBe(35000);
    expect(r?.walletProvider).toBe("jazzcash");
    expect(receiptLabel(12)).toBe("RXR-000012");
    expect(parseReceipt({ awb: "X" })).toBeNull();
  });
});
