import { describe, expect, it } from "vitest";
import { INCIDENT_MSG, parseQueue, SEVERITY_LABEL } from "./incidents-queue";

describe("incident queue", () => {
  it("reads rows and drops bad ones", () => {
    const q = parseQueue([
      {
        id: "i1",
        kind: "THEFT",
        severity: 4,
        status: "OPEN",
        description: "Two parcels missing",
        node: "ISB-HUB-01",
        awb: null,
        reported_by: "Ahmed",
        assigned_to: null,
        assigned_to_me: false,
        created_at: "2026-12-19T00:00:00Z",
        due_at: "2026-12-19T02:00:00Z",
        overdue: true,
        closing_note: null,
        can_work: true,
        notes: [{ at: "x", by: "Ahmed", note: "Camera checked" }],
      },
      { id: "i2", severity: 9, status: "OPEN" },
    ]);
    expect(q).toHaveLength(1);
    expect(q[0]?.overdue).toBe(true);
    expect(q[0]?.notes[0]?.note).toBe("Camera checked");
    expect(SEVERITY_LABEL[4]).toContain("2 h");
    expect(INCIDENT_MSG.not_allowed).toBeTruthy();
  });
});
