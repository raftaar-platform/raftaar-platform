/** Linehaul incidents and operator scorecard (T-134, FL-13). Pure helpers and EN/UR text. */
import { type OperatorBand, type OperatorCounts, operatorScore } from "@raftaar/domain";

export type IncidentKind = "SEAL_MISMATCH" | "MISSING_PARCEL" | "EXTRA_PARCEL";

export interface Incident {
  readonly id: number;
  readonly kind: IncidentKind;
  readonly crate: string;
  readonly awb: string | null;
  readonly createdAt: string;
  readonly resolvedAt: string | null;
  readonly note: string | null;
}

export type IncidentError = "not_manager" | "already" | "note" | "failed";
export function incidentError(m: string | null | undefined): IncidentError {
  const s = m ?? "";
  if (s.includes("NOT_HUB_MANAGER")) return "not_manager";
  if (s.includes("INCIDENT_ALREADY_RESOLVED")) return "already";
  if (s.includes("NOTE_REQUIRED")) return "note";
  return "failed";
}

export interface OperatorRow extends OperatorCounts {
  readonly name: string;
  readonly score: number | null;
  readonly band: OperatorBand;
}

const n = (v: unknown) => (typeof v === "number" ? v : Number(v) || 0);

export function parseOperatorRows(v: unknown): OperatorRow[] {
  if (!Array.isArray(v)) return [];
  return v
    .filter((r): r is Record<string, unknown> => Boolean(r) && typeof r === "object")
    .map((r) => {
      const c: OperatorCounts = {
        trips: n(r.trips),
        lateTrips: n(r.late_trips),
        cratesReceived: n(r.crates_received),
        sealProblems: n(r.seal_problems),
        parcelsExpected: n(r.parcels_expected),
        parcelsMissing: n(r.parcels_missing),
      };
      return {
        name: typeof r.operator_name === "string" ? r.operator_name : "—",
        ...c,
        ...operatorScore(c),
      };
    });
}

export const INCIDENT_TEXT = {
  en: {
    title: "Incidents and bus operators",
    back: "Back to hub",
    open: "Open incidents",
    none: "No open incidents.",
    kinds: {
      SEAL_MISMATCH: "Seal did not match",
      MISSING_PARCEL: "Parcel missing from crate",
      EXTRA_PARCEL: "Parcel not on this crate",
    } as Record<IncidentKind, string>,
    note: "What was found and done (for the record)",
    resolve: "Close incident",
    closed: "Recently closed",
    managerOnly: "Only the hub manager can close incidents.",
    ok: "Incident closed",
    operators: "Bus operators (last 30 days)",
    cols: ["Operator", "Trips", "Late", "Seal problems", "Missing", "Score"],
    bands: { new: "New", good: "Good", watch: "Watch", poor: "Poor" } as Record<
      OperatorBand,
      string
    >,
    scoreHint:
      "Score: seal problems 40, missing parcels 40, late arrivals 20 (2-hour grace). Needs 3 trips.",
    errors: {
      not_manager: "Only the hub manager can close incidents.",
      already: "Already closed.",
      note: "Write at least a few words about what happened.",
      failed: "Could not save. Try again.",
    } as Record<IncidentError, string>,
  },
  ur: {
    title: "واقعات اور بس کمپنیاں",
    back: "ہب پر واپس",
    open: "کھلے واقعات",
    none: "کوئی کھلا واقعہ نہیں۔",
    kinds: {
      SEAL_MISMATCH: "سیل نہیں ملی",
      MISSING_PARCEL: "کریٹ سے پارسل غائب",
      EXTRA_PARCEL: "پارسل اس کریٹ کا نہیں",
    } as Record<IncidentKind, string>,
    note: "کیا ملا اور کیا کیا گیا (ریکارڈ کے لیے)",
    resolve: "واقعہ بند کریں",
    closed: "حال ہی میں بند",
    managerOnly: "صرف ہب مینیجر واقعات بند کر سکتا ہے۔",
    ok: "واقعہ بند ہو گیا",
    operators: "بس کمپنیاں (پچھلے 30 دن)",
    cols: ["کمپنی", "سفر", "تاخیر", "سیل مسئلے", "غائب", "اسکور"],
    bands: { new: "نئی", good: "اچھی", watch: "نظر رکھیں", poor: "کمزور" } as Record<
      OperatorBand,
      string
    >,
    scoreHint: "اسکور: سیل مسئلے 40، غائب پارسل 40، تاخیر 20 (2 گھنٹے رعایت)۔ کم از کم 3 سفر۔",
    errors: {
      not_manager: "صرف ہب مینیجر واقعات بند کر سکتا ہے۔",
      already: "پہلے ہی بند ہے۔",
      note: "جو ہوا اس کے بارے میں چند الفاظ لکھیں۔",
      failed: "محفوظ نہیں ہو سکا، دوبارہ کوشش کریں",
    } as Record<IncidentError, string>,
  },
} as const;
