import { describe, expect, it } from "vitest";
import {
  alertsAdmins,
  incidentDueAt,
  incidentDueHours,
  isIncidentOverdue,
} from "../src/incident.js";

describe("incident queue (T-146)", () => {
  it("gives each severity a due time", () => {
    expect([4, 3, 2, 1].map((s) => incidentDueHours(s as 1 | 2 | 3 | 4))).toEqual([2, 8, 24, 72]);
    expect(incidentDueAt(new Date("2026-12-19T00:00:00Z"), 4).toISOString()).toBe(
      "2026-12-19T02:00:00.000Z",
    );
  });
  it("marks overdue only open work", () => {
    const dueAt = new Date("2026-12-19T02:00:00Z");
    const now = new Date("2026-12-19T03:00:00Z");
    expect(isIncidentOverdue({ status: "OPEN", dueAt }, now)).toBe(true);
    expect(isIncidentOverdue({ status: "INVESTIGATING", dueAt }, now)).toBe(true);
    expect(isIncidentOverdue({ status: "CLOSED", dueAt }, now)).toBe(false);
    expect(isIncidentOverdue({ status: "OPEN", dueAt }, new Date("2026-12-19T01:00:00Z"))).toBe(
      false,
    );
  });
  it("alerts admins only for critical", () => {
    expect(alertsAdmins(4)).toBe(true);
    expect(alertsAdmins(3)).toBe(false);
  });
});
