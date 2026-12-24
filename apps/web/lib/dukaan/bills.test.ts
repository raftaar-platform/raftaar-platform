import { describe, expect, it } from "vitest";
import { billPlainText, billShareLink, billTime, mergeBills } from "./bills";
import { type DukaanEvent, type ShopBill, validDukaanEvents } from "./dukaan-events";

const id = (n: number) => `8b0d3c2e-1f4a-4c5b-9d6e-7f8a9b0c1d${String(n).padStart(2, "0")}`;
const at = "2026-12-24T10:00:00.000Z";

const saleEvent: DukaanEvent = {
  client_event_id: id(1),
  event_type: "bill_created",
  client_created_at: at,
  payload: {
    bill_id: id(2),
    bill_no: "AS9J-0001",
    payment_mode: "cash",
    customer_name: "Ahmed",
    customer_phone: "+923001234567",
    subtotal_minor: 67000,
    discount_minor: 500,
    total_minor: 66500,
    lines: [
      {
        line_id: id(3),
        item_id: id(4),
        variant_id: null,
        name: "Rice",
        qty: 1.5,
        unit_price_minor: 33333,
        discount_minor: 1000,
      },
      {
        line_id: id(5),
        item_id: id(6),
        variant_id: null,
        name: "صابن",
        qty: 3,
        unit_price_minor: 6000,
        discount_minor: 0,
      },
    ],
  },
};
const returnEvent: DukaanEvent = {
  client_event_id: id(7),
  event_type: "bill_returned",
  client_created_at: "2026-12-24T11:00:00.000Z",
  payload: {
    bill_id: id(8),
    bill_no: "AS9J-0002",
    original_bill_id: id(2),
    total_minor: 5955,
    lines: [{ line_id: id(9), original_line_id: id(5), qty: 1, amount_minor: 5955 }],
  },
};

describe("Dukaan OS bills on the phone (T-571)", () => {
  it("accepts well-formed bill and return events and refuses broken ones", () => {
    expect(validDukaanEvents([saleEvent, returnEvent])).toHaveLength(2);
    const bad = { ...saleEvent, payload: { ...saleEvent.payload, bill_no: "x" } };
    expect(validDukaanEvents([bad])).toBeNull();
    const noLines = { ...saleEvent, payload: { ...saleEvent.payload, lines: [] } };
    expect(validDukaanEvents([noLines])).toBeNull();
    const udhaar = { ...saleEvent, payload: { ...saleEvent.payload, payment_mode: "udhaar" } };
    expect(validDukaanEvents([udhaar])).toBeNull();
    const badRet = {
      ...returnEvent,
      payload: { ...returnEvent.payload, lines: [{ line_id: id(9), qty: 1, amount_minor: 1 }] },
    };
    expect(validDukaanEvents([badRet])).toBeNull();
  });
  it("shows queued bills at once, with amounts from the domain rules and returns counted", () => {
    const all = mergeBills([], [saleEvent, returnEvent]);
    expect(all.map((b) => b.bill_no)).toEqual(["AS9J-0002", "AS9J-0001"]);
    const sale = all[1] as ShopBill;
    expect(sale.pending).toBe(true);
    expect(sale.lines.map((l) => l.amount_minor)).toEqual([49000, 18000]);
    expect(sale.lines[1]?.returned_qty).toBe(1);
    const ret = all[0] as ShopBill;
    expect(ret.kind).toBe("return");
    expect(ret.lines[0]?.name).toBe("صابن");
    expect(ret.customer_name).toBe("Ahmed");
  });
  it("does not repeat a bill the server already has", () => {
    const server = mergeBills([], [saleEvent]).map((b) => ({ ...b, pending: false }));
    expect(mergeBills(server, [saleEvent])).toHaveLength(1);
  });
  it("writes a plain-text bill with the not-FBR line, in Urdu and English", () => {
    const [sale] = mergeBills([], [saleEvent]);
    const ur = billPlainText("ur", "Ahmed Kiryana", sale as ShopBill);
    expect(ur).toContain("بل AS9J-0001");
    expect(ur).toContain("یہ FBR ٹیکس انوائس نہیں ہے۔");
    expect(ur).toContain("Rice: 1.5 × Rs 333.33 = Rs 490 (−Rs 10)");
    const en = billPlainText("en", "Ahmed Kiryana", sale as ShopBill);
    expect(en).toContain("Total: Rs 665 (Cash)");
    expect(en).toContain("This is not an FBR tax invoice.");
    const all = mergeBills([], [saleEvent, returnEvent]);
    expect(billPlainText("en", "S", all[0] as ShopBill, "AS9J-0001")).toContain(
      "Return AS9J-0002 (of bill AS9J-0001)",
    );
  });
  it("shows bill time in Pakistan time", () => {
    expect(billTime("2026-12-24T10:00:00.000Z")).toBe("2026-12-24 15:00");
    expect(billTime("bad")).toBe("bad");
  });
  it("shares straight to a Pakistani mobile, else lets the shopkeeper pick a chat", () => {
    expect(billShareLink("hi", "+923001234567")).toBe("https://wa.me/923001234567?text=hi");
    expect(billShareLink("hi", null)).toBe("https://wa.me/?text=hi");
  });
});
