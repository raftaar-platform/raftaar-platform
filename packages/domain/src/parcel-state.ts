/**
 * Parcel lifecycle state machine (PRD §2, business rules BR-01 and BR-04/05).
 *
 * The same function runs in the browser, the rider app (offline) and the database
 * trigger layer, so a transition that is illegal here is illegal everywhere.
 * States are never skipped: every hop must be an explicit, allowed edge.
 */

export const PARCEL_STATES = [
  "BOOKED",
  "CONFIRMED",
  "PICKUP_FAILED",
  "PICKED",
  "IN_HUB",
  "IN_TRANSIT",
  "DEST_HUB",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
  "ATTEMPT_FAILED",
  "RTO_INITIATED",
  "RTO_DELIVERED",
  "ON_HOLD",
  "LOST_DAMAGED",
  "CANCELLED",
] as const;

export type ParcelState = (typeof PARCEL_STATES)[number];

export const TERMINAL_STATES: ReadonlySet<ParcelState> = new Set([
  "DELIVERED",
  "RTO_DELIVERED",
  "LOST_DAMAGED",
  "CANCELLED",
]);

export const MAX_DELIVERY_ATTEMPTS = 3;

/** Allowed edges. Anything not listed is rejected. */
const TRANSITIONS: Readonly<Record<ParcelState, readonly ParcelState[]>> = {
  BOOKED: ["CONFIRMED", "CANCELLED"],
  CONFIRMED: ["PICKED", "PICKUP_FAILED", "CANCELLED"],
  PICKUP_FAILED: ["CONFIRMED", "CANCELLED"],
  // Walk-in counter bookings are PICKED at the counter and then scanned into the hub.
  PICKED: ["IN_HUB", "LOST_DAMAGED"],
  IN_HUB: ["IN_TRANSIT", "OUT_FOR_DELIVERY", "ON_HOLD", "RTO_INITIATED", "LOST_DAMAGED"],
  IN_TRANSIT: ["DEST_HUB", "LOST_DAMAGED"],
  // DEST_HUB -> DELIVERED: buyer collects at the counter (T-138, ADR 0024, founder 16 Dec 2026).
  DEST_HUB: ["OUT_FOR_DELIVERY", "DELIVERED", "ON_HOLD", "RTO_INITIATED", "LOST_DAMAGED"],
  OUT_FOR_DELIVERY: ["DELIVERED", "ATTEMPT_FAILED", "LOST_DAMAGED"],
  ATTEMPT_FAILED: ["OUT_FOR_DELIVERY", "ON_HOLD", "RTO_INITIATED"],
  ON_HOLD: ["IN_HUB", "DEST_HUB", "OUT_FOR_DELIVERY", "RTO_INITIATED", "LOST_DAMAGED"],
  RTO_INITIATED: ["RTO_DELIVERED", "LOST_DAMAGED"],
  DELIVERED: [],
  RTO_DELIVERED: [],
  LOST_DAMAGED: [],
  CANCELLED: [],
};

/**
 * Proof of delivery (BR-01, revised 29 Nov 2026 — no SMS in Release 1).
 * Photo and GPS are always required. Identity is confirmed either by the OTP
 * emailed to the buyer, or — when the buyer has no email or the OTP does not
 * arrive — by a recorded hub phone call plus the receiver's name.
 */
export type DeliveryVerification =
  | { readonly method: "EMAIL_OTP"; readonly otpVerified: boolean }
  | {
      readonly method: "HUB_CALL";
      readonly callLogId: string;
      readonly receiverName: string;
    }
  | {
      /** Collection at an outlet or hub counter (T-138, ADR 0024): no rider GPS. */
      readonly method: "COUNTER_OTP";
      readonly codeVerified: boolean;
      readonly receiverName: string;
      readonly nodeId: string;
    };

export interface DeliveryProof {
  readonly photoId: string;
  /** Required for EMAIL_OTP and HUB_CALL (door delivery); not used for COUNTER_OTP. */
  readonly gps?: { readonly lat: number; readonly lng: number; readonly accuracyM: number };
  readonly verification: DeliveryVerification;
}

export interface TransitionContext {
  /** Delivery attempts already made, including failed ones. */
  readonly attemptsMade: number;
  /** Required when moving to DELIVERED. */
  readonly proof?: DeliveryProof;
  /** Required when moving to ON_HOLD, ATTEMPT_FAILED, PICKUP_FAILED, CANCELLED, LOST_DAMAGED. */
  readonly reasonCode?: string;
}

export type TransitionResult =
  | { readonly ok: true; readonly to: ParcelState }
  | { readonly ok: false; readonly code: TransitionErrorCode; readonly message: string };

export type TransitionErrorCode =
  | "TERMINAL_STATE"
  | "ILLEGAL_TRANSITION"
  | "MAX_ATTEMPTS_REACHED"
  | "PROOF_REQUIRED"
  | "PROOF_INVALID"
  | "REASON_REQUIRED";

const REASON_REQUIRED: ReadonlySet<ParcelState> = new Set([
  "ON_HOLD",
  "ATTEMPT_FAILED",
  "PICKUP_FAILED",
  "CANCELLED",
  "LOST_DAMAGED",
]);

/** GPS fixes worse than this are rejected as proof (metres). */
export const MAX_GPS_ACCURACY_M = 100;

export function allowedNextStates(from: ParcelState): readonly ParcelState[] {
  return TRANSITIONS[from];
}

/**
 * Read-only check (T-029): may a parcel move from `from` to `to` with this context?
 * Same rules as transition(); when the answer is no, `reason` says why in plain words.
 */
export function canTransition(
  from: ParcelState,
  to: ParcelState,
  ctx: TransitionContext,
):
  | { readonly allowed: true }
  | { readonly allowed: false; readonly code: TransitionErrorCode; readonly reason: string } {
  const r = transition(from, to, ctx);
  return r.ok ? { allowed: true } : { allowed: false, code: r.code, reason: r.message };
}

function fail(code: TransitionErrorCode, message: string): TransitionResult {
  return { ok: false, code, message };
}

function validateProof(
  from: ParcelState,
  proof: DeliveryProof | undefined,
): TransitionResult | null {
  if (!proof) return fail("PROOF_REQUIRED", "Photo, GPS and buyer verification are required");
  if (!proof.photoId) return fail("PROOF_INVALID", "Delivery photo is missing");
  const counter = proof.verification.method === "COUNTER_OTP";
  if (counter !== (from === "DEST_HUB")) {
    return fail(
      "PROOF_INVALID",
      counter
        ? "Counter collection is only for parcels waiting at a hub"
        : "At the hub, use counter collection",
    );
  }
  if (proof.verification.method === "COUNTER_OTP") {
    const v = proof.verification;
    if (!v.codeVerified) return fail("PROOF_INVALID", "Collection code has not been verified");
    if (!v.receiverName.trim() || !v.nodeId)
      return fail("PROOF_INVALID", "Receiver name and hub are required");
    return null;
  }
  if (!proof.gps) return fail("PROOF_INVALID", "GPS is required for door delivery");
  const { lat, lng, accuracyM } = proof.gps;
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    return fail("PROOF_INVALID", "GPS coordinates are out of range");
  }
  if (!(accuracyM > 0 && accuracyM <= MAX_GPS_ACCURACY_M)) {
    return fail("PROOF_INVALID", `GPS accuracy must be within ${MAX_GPS_ACCURACY_M} m`);
  }
  const v = proof.verification;
  if (v.method === "EMAIL_OTP" && !v.otpVerified) {
    return fail("PROOF_INVALID", "Buyer OTP has not been verified");
  }
  if (v.method === "HUB_CALL" && (!v.callLogId || !v.receiverName.trim())) {
    return fail("PROOF_INVALID", "Hub call record and receiver name are required");
  }
  return null;
}

export function transition(
  from: ParcelState,
  to: ParcelState,
  ctx: TransitionContext,
): TransitionResult {
  if (TERMINAL_STATES.has(from)) {
    return fail("TERMINAL_STATE", `${from} is final and cannot change`);
  }
  if (!TRANSITIONS[from].includes(to)) {
    return fail("ILLEGAL_TRANSITION", `Cannot move from ${from} to ${to}`);
  }
  if (REASON_REQUIRED.has(to) && !ctx.reasonCode?.trim()) {
    return fail("REASON_REQUIRED", `A reason code is required to move to ${to}`);
  }
  if (to === "OUT_FOR_DELIVERY" && ctx.attemptsMade >= MAX_DELIVERY_ATTEMPTS) {
    return fail(
      "MAX_ATTEMPTS_REACHED",
      `${MAX_DELIVERY_ATTEMPTS} attempts already made — parcel must go on hold or return`,
    );
  }
  if (to === "DELIVERED") {
    const proofError = validateProof(from, ctx.proof);
    if (proofError) return proofError;
  }
  return { ok: true, to };
}
