import { describe, expect, it } from "vitest";
import {
  complaintErrorFrom,
  isComplaintError,
  isOpen,
  parseComplaints,
} from "../lib/public/complaints";

describe("complaints", () => {
  const rows = [
    {
      id: "d1",
      ref: "RXC-000001",
      category: "DAMAGED",
      description: "Box arrived crushed.",
      status: "UNDER_REVIEW",
      outcome: null,
      resolution_note: null,
      created_at: "2026-12-02T10:00:00Z",
      parcels: { awb: "REPK0000000018", sellers: { business_name: "Sample Shop" } },
      dispute_notes: [
        { id: 3, author_id: "staff", note: "Looking into it.", created_at: "2026-12-02T11:00:00Z" },
        { id: 2, author_id: "me", note: "Photo on WhatsApp.", created_at: "2026-12-02T10:30:00Z" },
      ],
    },
    { id: "bad", category: "NOPE", status: "OPEN" },
  ];

  it("reads complaints, orders messages and never names staff", () => {
    const [c, ...rest] = parseComplaints(rows, "me");
    expect(rest).toHaveLength(0);
    expect(c?.awb).toBe("REPK0000000018");
    expect(c?.seller).toBe("Sample Shop");
    expect(c?.notes.map((n) => [n.id, n.mine])).toEqual([
      [2, true],
      [3, false],
    ]);
    expect(JSON.stringify(c)).not.toContain("staff");
    expect(isOpen(c?.status ?? "RESOLVED")).toBe(true);
  });

  it("maps refusals to messages", () => {
    expect(complaintErrorFrom("DISPUTE_ALREADY_OPEN")).toBe("already");
    expect(complaintErrorFrom("NOT_ALLOWED_FOR_THIS_PARCEL")).toBe("not_found");
    expect(complaintErrorFrom("DISPUTE_CLOSED")).toBe("closed");
    expect(complaintErrorFrom("x")).toBe("failed");
    expect(isComplaintError("already")).toBe(true);
    expect(parseComplaints(null, "me")).toEqual([]);
  });
});
