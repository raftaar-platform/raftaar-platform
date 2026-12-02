/** Complaints (disputes) for sellers and admins (T-110). Pure helpers, tested. */
export const CATEGORIES = [
  "NOT_DELIVERED",
  "DAMAGED",
  "COD_SHORT",
  "WRONG_ITEM",
  "LATE",
  "OTHER",
] as const;
export type Category = (typeof CATEGORIES)[number];
export const OUTCOMES = [
  "SELLER_COMPENSATED",
  "PARTIAL",
  "RAFTAAR_NOT_AT_FAULT",
  "WITHDRAWN",
] as const;
export type Outcome = (typeof OUTCOMES)[number];
export type ComplaintStatus = "OPEN" | "UNDER_REVIEW" | "RESOLVED" | "REJECTED";

export const isCategory = (v: unknown): v is Category =>
  (CATEGORIES as readonly unknown[]).includes(v);
export const isOutcome = (v: unknown): v is Outcome => (OUTCOMES as readonly unknown[]).includes(v);
export const isOpen = (s: ComplaintStatus) => s === "OPEN" || s === "UNDER_REVIEW";

export interface ComplaintNote {
  readonly id: number;
  /** The signed-in person wrote it; otherwise it is shown as "Raftaar team" (no staff names). */
  readonly mine: boolean;
  readonly note: string;
  readonly at: string;
}

export interface Complaint {
  readonly id: string;
  readonly ref: string;
  readonly awb: string;
  readonly category: Category;
  readonly description: string;
  readonly status: ComplaintStatus;
  readonly outcome: Outcome | null;
  readonly resolution: string | null;
  readonly createdAt: string;
  readonly seller?: string;
  readonly notes: readonly ComplaintNote[];
}

const STATUSES: readonly ComplaintStatus[] = ["OPEN", "UNDER_REVIEW", "RESOLVED", "REJECTED"];

/** Rows from disputes + parcels(awb, sellers(business_name)) + dispute_notes. */
export function parseComplaints(rows: unknown, me: string): Complaint[] {
  if (!Array.isArray(rows)) return [];
  return rows.flatMap((r: Record<string, unknown>) => {
    const parcel = (Array.isArray(r.parcels) ? r.parcels[0] : r.parcels) as Record<
      string,
      unknown
    > | null;
    const sellerRel = parcel?.sellers as
      { business_name?: unknown } | { business_name?: unknown }[] | undefined;
    const seller = (Array.isArray(sellerRel) ? sellerRel[0] : sellerRel)?.business_name;
    if (
      typeof r.id !== "string" ||
      !isCategory(r.category) ||
      !STATUSES.includes(r.status as ComplaintStatus)
    )
      return [];
    const notes = (Array.isArray(r.dispute_notes) ? r.dispute_notes : []) as Record<
      string,
      unknown
    >[];
    return [
      {
        id: r.id,
        ref: typeof r.ref === "string" ? r.ref : "",
        awb: typeof parcel?.awb === "string" ? parcel.awb : "",
        category: r.category,
        description: typeof r.description === "string" ? r.description : "",
        status: r.status as ComplaintStatus,
        outcome: isOutcome(r.outcome) ? r.outcome : null,
        resolution: typeof r.resolution_note === "string" ? r.resolution_note : null,
        createdAt: typeof r.created_at === "string" ? r.created_at : "",
        ...(typeof seller === "string" ? { seller } : {}),
        notes: notes
          .filter((n) => typeof n.note === "string")
          .map((n) => ({
            id: Number(n.id),
            mine: n.author_id === me,
            note: String(n.note),
            at: typeof n.created_at === "string" ? n.created_at : "",
          }))
          .sort((a, b) => a.id - b.id),
      },
    ];
  });
}

export type ComplaintError =
  "awb" | "category" | "description" | "note" | "already" | "not_found" | "closed" | "failed";

export function complaintErrorFrom(message: string): ComplaintError {
  if (message.includes("DISPUTE_ALREADY_OPEN")) return "already";
  if (message.includes("NOT_ALLOWED")) return "not_found";
  if (message.includes("DISPUTE_CLOSED") || message.includes("DISPUTE_NOT_OPEN")) return "closed";
  if (message.includes("description") || message.includes("check constraint")) return "description";
  return "failed";
}

export const COMPLAINT_ERRORS: readonly ComplaintError[] = [
  "awb",
  "category",
  "description",
  "note",
  "already",
  "not_found",
  "closed",
  "failed",
];
export const isComplaintError = (v: unknown): v is ComplaintError =>
  (COMPLAINT_ERRORS as readonly unknown[]).includes(v);

/** The select used by both pages (RLS limits rows to what the caller may see). */
export const COMPLAINT_SELECT =
  "id, ref, category, description, status, outcome, resolution_note, created_at, parcels(awb, sellers(business_name)), dispute_notes(id, author_id, note, created_at)";
