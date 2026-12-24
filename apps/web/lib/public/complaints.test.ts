import { describe, expect, it } from "vitest";
import { appealErrorFrom, canAppeal, complaintErrorFrom } from "./complaints";

describe("appeals (T-141)", () => {
  const base = {
    id: "d1",
    ref: "RXC-000001",
    awb: "REPK0000000018",
    category: "DAMAGED" as const,
    description: "Box crushed at the door",
    status: "RESOLVED" as const,
    outcome: "PARTIAL" as const,
    resolution: "Half",
    createdAt: "2026-12-01T00:00:00Z",
    notes: [],
    resolvedAt: "2026-12-10T00:00:00Z",
    appeal: null,
    compensationMinor: 0,
  };
  it("allows one appeal within 7 days of the decision", () => {
    const now = Date.parse("2026-12-12T00:00:00Z");
    expect(canAppeal(base, now)).toBe(true);
    expect(canAppeal(base, Date.parse("2026-12-18T00:00:00Z"))).toBe(false);
    expect(canAppeal({ ...base, appeal: { status: "OPEN", note: null } }, now)).toBe(false);
    expect(canAppeal({ ...base, status: "OPEN" }, now)).toBe(false);
    expect(canAppeal({ ...base, outcome: "WITHDRAWN" }, now)).toBe(false);
  });
  it("turns appeal answers into errors", () => {
    expect(appealErrorFrom("ok")).toBeNull();
    expect(appealErrorFrom("too_late")).toBe("appeal_late");
    expect(appealErrorFrom("already")).toBe("appeal_done");
    expect(appealErrorFrom("reason")).toBe("appeal_reason");
    expect(appealErrorFrom("not_closed")).toBe("closed");
    expect(appealErrorFrom("x")).toBe("failed");
    expect(complaintErrorFrom("DISPUTE_WINDOW_CLOSED")).toBe("window");
    expect(complaintErrorFrom("EVIDENCE_MISSING")).toBe("photo");
  });
});
