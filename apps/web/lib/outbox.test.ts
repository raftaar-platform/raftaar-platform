import { describe, expect, it } from "vitest";
import { backoffMs, isFinished, makeEvent, parseOutcomes, validEvents } from "./outbox";

const ID = "00000000-0000-4000-8000-000000000001";

describe("outbox events", () => {
  it("builds and validates", () => {
    const e = makeEvent(
      "attempt_failed",
      { awb: "REPK0000000001", reason: "other" },
      ID,
      new Date("2026-12-03T10:00:00Z"),
    );
    expect(validEvents([e])).toEqual([e]);
  });
  it("refuses bad batches", () => {
    const e = makeEvent("attempt_failed", { awb: "x" }, ID, new Date());
    expect(validEvents([])).toBeNull();
    expect(validEvents("x")).toBeNull();
    expect(validEvents([{ ...e, client_event_id: "nope" }])).toBeNull();
    expect(validEvents([{ ...e, event_type: "rider_deliver" }])).toBeNull();
    // ADR 0020: an offline delivery (code checked on the server) is a known event
    expect(validEvents([{ ...e, event_type: "deliver" }])).toHaveLength(1);
    expect(validEvents([{ ...e, client_created_at: "soon" }])).toBeNull();
    expect(validEvents([{ ...e, payload: [1] }])).toBeNull();
    expect(validEvents([{ ...e, payload: { big: "x".repeat(3000) } }])).toBeNull();
    expect(validEvents(Array.from({ length: 101 }, () => e))).toBeNull();
  });
});

describe("sync outcomes", () => {
  it("parses and finishes", () => {
    const r = parseOutcomes([
      { client_event_id: ID, status: "APPLIED", result: { ok: true } },
      {
        client_event_id: "b",
        status: "CONFLICT",
        result: { ok: false, error: "NOT_OUT_FOR_DELIVERY" },
      },
      { client_event_id: "c", status: "WEIRD" },
      7,
    ]);
    expect(r).toEqual([
      { client_event_id: ID, status: "APPLIED" },
      { client_event_id: "b", status: "CONFLICT", error: "NOT_OUT_FOR_DELIVERY" },
    ]);
    expect(isFinished("APPLIED")).toBe(true);
    expect(isFinished("RECEIVED")).toBe(false);
  });
  it("backs off and caps", () => {
    expect(backoffMs(0)).toBe(15_000);
    expect(backoffMs(2)).toBe(60_000);
    expect(backoffMs(50)).toBe(300_000);
  });
});
