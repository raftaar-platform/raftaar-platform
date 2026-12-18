/**
 * Incident queue rules (T-146, FL-26): how fast each severity must be picked up and closed.
 * Severity 1 low .. 4 critical. Mirrors private.incident_due_hours in SQL.
 */
export type Severity = 1 | 2 | 3 | 4;

const DUE_HOURS: Record<Severity, number> = { 4: 2, 3: 8, 2: 24, 1: 72 };

export const incidentDueHours = (s: Severity): number => DUE_HOURS[s];

export function incidentDueAt(createdAt: Date, s: Severity): Date {
  return new Date(createdAt.getTime() + DUE_HOURS[s] * 3600_000);
}

/** Open or investigating incidents past their due time are overdue; closed ones never are. */
export function isIncidentOverdue(
  i: { readonly status: "OPEN" | "INVESTIGATING" | "CLOSED"; readonly dueAt: Date },
  now: Date,
): boolean {
  return i.status !== "CLOSED" && now.getTime() > i.dueAt.getTime();
}

/** Critical incidents alert every admin at once by email. */
export const alertsAdmins = (s: Severity): boolean => s === 4;
