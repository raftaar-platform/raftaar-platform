/** Rider offline outbox (T-062, ADR 0006). Pure helpers here; IndexedDB access in outbox-store.ts. */

export const OUTBOX_EVENT_TYPES = [
  "attempt_failed",
  "pickup_scan",
  "pickup_failed",
  "deliver",
] as const;
export type OutboxEventType = (typeof OUTBOX_EVENT_TYPES)[number];

export interface OutboxEvent {
  readonly client_event_id: string;
  readonly event_type: OutboxEventType;
  readonly client_created_at: string;
  readonly payload: Readonly<Record<string, string | number | null>>;
}

export type SyncStatus = "RECEIVED" | "APPLIED" | "REJECTED" | "CONFLICT";

export interface SyncOutcome {
  readonly client_event_id: string;
  readonly status: SyncStatus;
  readonly error?: string;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isOutboxEventType(v: unknown): v is OutboxEventType {
  return typeof v === "string" && (OUTBOX_EVENT_TYPES as readonly string[]).includes(v);
}

export function makeEvent(
  type: OutboxEventType,
  payload: OutboxEvent["payload"],
  id: string,
  now: Date,
): OutboxEvent {
  return { client_event_id: id, event_type: type, client_created_at: now.toISOString(), payload };
}

/** Server-side check of what a phone sends: shape only; the database checks the rules. */
export function validEvents(v: unknown): OutboxEvent[] | null {
  if (!Array.isArray(v) || v.length === 0 || v.length > 100) return null;
  const out: OutboxEvent[] = [];
  for (const x of v) {
    if (!x || typeof x !== "object") return null;
    const e = x as Record<string, unknown>;
    const at = typeof e.client_created_at === "string" ? Date.parse(e.client_created_at) : NaN;
    if (typeof e.client_event_id !== "string" || !UUID.test(e.client_event_id)) return null;
    if (!isOutboxEventType(e.event_type) || !Number.isFinite(at)) return null;
    if (!e.payload || typeof e.payload !== "object" || Array.isArray(e.payload)) return null;
    if (JSON.stringify(e.payload).length > 2000) return null;
    out.push({
      client_event_id: e.client_event_id,
      event_type: e.event_type,
      client_created_at: new Date(at).toISOString(),
      payload: e.payload as OutboxEvent["payload"],
    });
  }
  return out;
}

/** An event is finished (removed from the phone) once the server applied, rejected or flagged it. */
export function isFinished(s: SyncStatus): boolean {
  return s !== "RECEIVED";
}

/** Wait before the next retry: 15 s, 30 s, 60 s … capped at 5 minutes. */
export function backoffMs(failures: number): number {
  return Math.min(300_000, 15_000 * 2 ** Math.max(0, Math.min(failures, 10)));
}

export function parseOutcomes(v: unknown): SyncOutcome[] {
  if (!Array.isArray(v)) return [];
  return v.flatMap((x) => {
    const r = x && typeof x === "object" ? (x as Record<string, unknown>) : {};
    const s = r.status;
    if (typeof r.client_event_id !== "string") return [];
    if (s !== "APPLIED" && s !== "REJECTED" && s !== "CONFLICT" && s !== "RECEIVED") return [];
    const res =
      r.result && typeof r.result === "object" ? (r.result as Record<string, unknown>) : {};
    return [
      {
        client_event_id: r.client_event_id,
        status: s,
        ...(typeof res.error === "string" ? { error: res.error } : {}),
      },
    ];
  });
}

export const OUTBOX_TEXT = {
  en: {
    offline:
      "You are offline. Deliveries with the buyer's code and failed attempts are saved on this phone and sent when you are back online.",
    pending: (n: number) => `${n} waiting to send`,
    sent: (n: number) => `${n} sent`,
    savedOffline:
      "Saved on this phone. It will be sent when you are online. Take the parcel back to the hub.",
    conflict: (awb: string) => `${awb}: changed while you were offline — check with your hub.`,
    install: "Add to home screen",
    deliveredOffline:
      "Saved on this phone with the buyer's code. It is checked when you are back online; if the code is wrong, the hub will call the buyer.",
  },
  ur: {
    offline:
      "آپ آف لائن ہیں۔ کوڈ والی ڈیلیوری اور ناکام کوشش اس فون میں محفوظ ہوں گی اور انٹرنیٹ آتے ہی بھیج دی جائیں گی۔",
    pending: (n: number) => `${n} بھیجنا باقی`,
    sent: (n: number) => `${n} بھیج دیے گئے`,
    savedOffline:
      "اس فون میں محفوظ ہو گیا۔ انٹرنیٹ آتے ہی بھیج دیا جائے گا۔ پارسل ہب پر واپس لے جائیں۔",
    conflict: (awb: string) => `${awb}: آپ کے آف لائن ہونے کے دوران بدل گیا — ہب سے رابطہ کریں۔`,
    install: "ہوم اسکرین پر لگائیں",
    deliveredOffline:
      "خریدار کے کوڈ کے ساتھ اس فون میں محفوظ ہو گیا۔ انٹرنیٹ آتے ہی کوڈ چیک ہو گا؛ کوڈ غلط ہوا تو ہب خریدار کو کال کرے گا۔",
  },
} as const;
