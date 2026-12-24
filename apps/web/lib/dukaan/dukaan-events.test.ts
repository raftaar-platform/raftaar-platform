import { describe, expect, it } from "vitest";
import {
  parseDukaanOutcomes,
  parseMyShop,
  rupeesToMinor,
  validDukaanEvents,
} from "./dukaan-events";

const id = "8b0d3c2e-1f4a-4c5b-9d6e-7f8a9b0c1d2e";
const at = "2026-12-24T10:00:00.000Z";

describe("Dukaan OS events (T-570)", () => {
  it("accepts well-formed item and move events", () => {
    const ev = [
      {
        client_event_id: id,
        event_type: "item_upserted",
        client_created_at: at,
        payload: { item_id: id, unit: "piece", name_ur: "صابن" },
      },
      {
        client_event_id: id,
        event_type: "stock_moved",
        client_created_at: at,
        payload: { item_id: id, qty: -2, reason: "sale", variant_id: null },
      },
    ];
    expect(validDukaanEvents(ev)).toHaveLength(2);
  });
  it("refuses unknown types, bad ids, zero quantities and empty batches", () => {
    expect(validDukaanEvents([])).toBeNull();
    expect(
      validDukaanEvents([
        { client_event_id: id, event_type: "bill_created", client_created_at: at, payload: {} },
      ]),
    ).toBeNull();
    expect(
      validDukaanEvents([
        {
          client_event_id: "x",
          event_type: "stock_moved",
          client_created_at: at,
          payload: { item_id: id, qty: 1, reason: "purchase" },
        },
      ]),
    ).toBeNull();
    expect(
      validDukaanEvents([
        {
          client_event_id: id,
          event_type: "stock_moved",
          client_created_at: at,
          payload: { item_id: id, qty: 0, reason: "purchase" },
        },
      ]),
    ).toBeNull();
  });
  it("reads outcomes and the shop", () => {
    expect(
      parseDukaanOutcomes([
        { client_event_id: id, status: "REJECTED", error: "BAD_QTY" },
        { status: "APPLIED" },
      ]),
    ).toEqual([{ client_event_id: id, status: "REJECTED", error: "BAD_QTY" }]);
    const s = parseMyShop({
      shop: { id, name: "Ahmed Kiryana", role: "owner" },
      items: [{ id, unit: "kg", stock: "2.5" }, { id: 1 }],
    });
    expect(s?.items).toHaveLength(1);
    expect(s?.items[0]?.stock).toBe(2.5);
    expect(parseMyShop(null)).toBeNull();
  });
  it("turns rupees into paisa", () => {
    expect(rupeesToMinor("1,250.5")).toBe(125050);
    expect(rupeesToMinor("")).toBeNull();
    expect(rupeesToMinor("abc")).toBeUndefined();
  });
});
