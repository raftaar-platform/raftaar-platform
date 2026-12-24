/** Incident queue (T-146, FL-26): parsing and labels. */
export interface QueueIncident {
  readonly id: string;
  readonly kind: string;
  readonly severity: 1 | 2 | 3 | 4;
  readonly status: "OPEN" | "INVESTIGATING" | "CLOSED";
  readonly description: string;
  readonly node: string | null;
  readonly awb: string | null;
  readonly reportedBy: string;
  readonly assignedTo: string | null;
  readonly assignedToMe: boolean;
  readonly createdAt: string;
  readonly dueAt: string;
  readonly overdue: boolean;
  readonly closingNote: string | null;
  readonly canWork: boolean;
  readonly notes: { at: string; by: string; note: string }[];
}

type Row = Record<string, unknown>;
const str = (v: unknown) => (typeof v === "string" && v ? v : null);

export function parseQueue(v: unknown): QueueIncident[] {
  if (!Array.isArray(v)) return [];
  return (v as Row[]).flatMap((r) => {
    const sev = Number(r.severity);
    const status = r.status;
    if (typeof r.id !== "string" || ![1, 2, 3, 4].includes(sev)) return [];
    if (status !== "OPEN" && status !== "INVESTIGATING" && status !== "CLOSED") return [];
    return [
      {
        id: r.id,
        kind: String(r.kind ?? ""),
        severity: sev as 1 | 2 | 3 | 4,
        status,
        description: String(r.description ?? ""),
        node: str(r.node),
        awb: str(r.awb),
        reportedBy: String(r.reported_by ?? ""),
        assignedTo: str(r.assigned_to),
        assignedToMe: r.assigned_to_me === true,
        createdAt: String(r.created_at ?? ""),
        dueAt: String(r.due_at ?? ""),
        overdue: r.overdue === true,
        closingNote: str(r.closing_note),
        canWork: r.can_work === true,
        notes: (Array.isArray(r.notes) ? (r.notes as Row[]) : []).map((n) => ({
          at: String(n.at ?? ""),
          by: String(n.by ?? ""),
          note: String(n.note ?? ""),
        })),
      },
    ];
  });
}

export const SEVERITY_LABEL: Record<1 | 2 | 3 | 4, string> = {
  4: "Critical (2 h)",
  3: "High (8 h)",
  2: "Medium (24 h)",
  1: "Low (72 h)",
};

export const INCIDENT_MSG: Record<string, string> = {
  ok: "Saved.",
  reported: "Incident reported.",
  note: "Write a note (closing needs at least 5 characters).",
  closed: "This incident is already closed.",
  description: "Describe what happened in 10-2000 characters.",
  not_allowed: "Only admins or this hub's manager can do that.",
  failed: "Could not save. Try again.",
};
