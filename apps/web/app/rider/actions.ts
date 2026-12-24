"use server";

import { isValidAwb } from "@raftaar/domain";
import { revalidatePath } from "next/cache";
import { parseOutcomes, type SyncOutcome, validEvents } from "../../lib/shared/outbox";
import {
  type DeliverError,
  deliverErrorFrom,
  imageType,
  isFailReason,
  isRetryDate,
} from "../../lib/rider/rider";
import {
  isPickupFailReason,
  type PickupError,
  pickupErrorFrom,
} from "../../lib/rider/rider-pickup";
import { supabaseServer } from "../../lib/supabase/server";
import { UUID } from "../../lib/shared/format";

export type RiderResult =
  | { readonly ok: true; readonly sentTo?: string }
  | { readonly ok: false; readonly error: DeliverError; readonly triesLeft?: number };

/** Emails a one-time code to the buyer (the database checks the rider and the limits). */
export async function sendOtp(awb: string): Promise<RiderResult> {
  if (!isValidAwb(awb)) return { ok: false, error: "failed" };
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc("request_delivery_otp", { p_awb: awb });
  if (error) return { ok: false, error: deliverErrorFrom(error.message) };
  return { ok: true, sentTo: String((data as { sent_to?: unknown } | null)?.sent_to ?? "") };
}

/** Uploads the delivery photo into the parcel's folder, then records the delivery with proof. */
export async function deliver(form: FormData): Promise<RiderResult> {
  const awb = String(form.get("awb") ?? "");
  const parcel = String(form.get("parcel") ?? "");
  const method = String(form.get("method") ?? "");
  const lat = Number(form.get("lat"));
  const lng = Number(form.get("lng"));
  const accuracy = Number(form.get("accuracy"));
  const otp = String(form.get("otp") ?? "").replace(/\D/g, "");
  const photo = form.get("photo");
  if (!isValidAwb(awb) || !UUID.test(parcel) || (method !== "EMAIL_OTP" && method !== "HUB_CALL"))
    return { ok: false, error: "failed" };
  if (!(photo instanceof File) || photo.size === 0 || photo.size > 5_000_000)
    return { ok: false, error: "photo" };
  if (!(accuracy > 0 && accuracy <= 100) || !Number.isFinite(lat) || !Number.isFinite(lng))
    return { ok: false, error: "gps" };
  const bytes = new Uint8Array(await photo.arrayBuffer());
  const type = imageType(bytes);
  if (!type) return { ok: false, error: "photo" };

  const supabase = await supabaseServer();
  const path = `${parcel}/${crypto.randomUUID()}.${type === "image/png" ? "png" : "jpg"}`;
  const up = await supabase.storage
    .from("pod-photos")
    .upload(path, bytes, { contentType: type, upsert: false });
  if (up.error) return { ok: false, error: "not_yours" };
  const { data, error } = await supabase.rpc("rider_deliver", {
    p_awb: awb,
    p_photo_path: path,
    p_lat: lat,
    p_lng: lng,
    p_accuracy_m: Math.round(accuracy * 10) / 10,
    p_method: method,
    p_otp: method === "EMAIL_OTP" ? otp : null,
  });
  if (error) return { ok: false, error: deliverErrorFrom(error.message) };
  const r = data as { ok?: boolean; error?: string; tries_left?: number } | null;
  if (!r?.ok)
    return {
      ok: false,
      error: deliverErrorFrom(r?.error ?? ""),
      triesLeft: Number(r?.tries_left ?? 0),
    };
  revalidatePath("/rider");
  return { ok: true };
}

/** ADR 0020: uploads a door photo saved offline; the outbox then sends the delivery with its path. */
export async function uploadPodPhoto(form: FormData): Promise<{ ok: boolean; path?: string }> {
  const parcel = String(form.get("parcel") ?? "");
  const photo = form.get("photo");
  if (!UUID.test(parcel) || !(photo instanceof File) || photo.size === 0 || photo.size > 5_000_000)
    return { ok: false };
  const bytes = new Uint8Array(await photo.arrayBuffer());
  const type = imageType(bytes);
  if (!type) return { ok: false };
  const supabase = await supabaseServer();
  const path = `${parcel}/${crypto.randomUUID()}.${type === "image/png" ? "png" : "jpg"}`;
  const up = await supabase.storage
    .from("pod-photos")
    .upload(path, bytes, { contentType: type, upsert: false });
  return up.error ? { ok: false } : { ok: true, path };
}

/** Records a failed attempt with its reason. */
export async function attemptFailed(
  awb: string,
  reason: string,
  gps: { lat: number; lng: number; accuracy: number } | null,
  retryOn: string | null = null,
): Promise<RiderResult> {
  if (!isValidAwb(awb) || !isFailReason(reason)) return { ok: false, error: "failed" };
  if (reason === "buyer_rescheduled" && !isRetryDate(retryOn, new Date()))
    return { ok: false, error: "retry_date" };
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("rider_attempt_failed", {
    p_awb: awb,
    p_reason: reason,
    p_lat: gps?.lat ?? null,
    p_lng: gps?.lng ?? null,
    p_accuracy_m: gps ? Math.round(gps.accuracy * 10) / 10 : null,
    p_retry_on: reason === "buyer_rescheduled" ? retryOn : null,
  });
  if (error) return { ok: false, error: deliverErrorFrom(error.message) };
  revalidatePath("/rider");
  return { ok: true };
}

/**
 * Offline outbox sync (T-062): store the phone's queued events once (submit_offline_events),
 * then apply this rider's pending ones through the same rules as the online screens.
 */
export async function syncOutbox(
  device: string,
  raw: unknown,
): Promise<{ readonly ok: boolean; readonly outcomes: SyncOutcome[] }> {
  const events = validEvents(raw);
  if (!events || !/^[A-Za-z0-9-]{6,100}$/.test(device)) return { ok: false, outcomes: [] };
  const supabase = await supabaseServer();
  const sub = await supabase.rpc("submit_offline_events", {
    p_device_id: device,
    p_events: events,
  });
  if (sub.error) return { ok: false, outcomes: [] };
  const { data, error } = await supabase.rpc("apply_my_sync_events", { p_limit: 100 });
  if (error) return { ok: false, outcomes: [] };
  const applied = parseOutcomes(data);
  // Events already processed earlier (a resend after a lost reply) come back from the store step.
  const done = new Set(applied.map((o) => o.client_event_id));
  const earlier = parseOutcomes(
    (Array.isArray(sub.data) ? sub.data : []).filter(
      (r: { client_event_id?: string }) => !done.has(String(r.client_event_id)),
    ),
  );
  revalidatePath("/rider");
  return { ok: true, outcomes: [...applied, ...earlier] };
}

export type PickupResult =
  | { readonly ok: true; readonly left?: number }
  | { readonly ok: false; readonly error: PickupError };

const gpsArgs = (gps: { lat: number; lng: number; accuracy: number } | null) => ({
  p_lat: gps?.lat ?? null,
  p_lng: gps?.lng ?? null,
  p_accuracy_m: gps ? Math.round(gps.accuracy * 10) / 10 : null,
});

/** One parcel scanned at the seller's door (T-063). Double scans are safe in the database. */
export async function pickupScan(
  pickup: string,
  awb: string,
  gps: { lat: number; lng: number; accuracy: number } | null,
): Promise<PickupResult> {
  if (!UUID.test(pickup) || !isValidAwb(awb)) return { ok: false, error: "not_in_pickup" };
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc("rider_pickup_scan", {
    p_pickup: pickup,
    p_awb: awb,
    ...gpsArgs(gps),
  });
  if (error) return { ok: false, error: pickupErrorFrom(error.message) };
  revalidatePath("/rider");
  return { ok: true, left: Number((data as { left?: unknown } | null)?.left ?? 0) };
}

/** Nothing could be collected: every parcel of the pickup goes to PICKUP_FAILED with the reason. */
export async function pickupFailed(
  pickup: string,
  reason: string,
  gps: { lat: number; lng: number; accuracy: number } | null,
): Promise<PickupResult> {
  if (!UUID.test(pickup) || !isPickupFailReason(reason)) return { ok: false, error: "reason" };
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("rider_pickup_failed", {
    p_pickup: pickup,
    p_reason: reason,
    ...gpsArgs(gps),
  });
  if (error) return { ok: false, error: pickupErrorFrom(error.message) };
  revalidatePath("/rider");
  return { ok: true };
}

/** Seller signs on the phone: upload the PNG into the pickup's folder, then close the pickup. */
export async function completePickup(form: FormData): Promise<PickupResult> {
  const pickup = String(form.get("pickup") ?? "");
  const signer = String(form.get("signer") ?? "").trim();
  const sig = form.get("signature");
  const lat = Number(form.get("lat"));
  const lng = Number(form.get("lng"));
  const accuracy = Number(form.get("accuracy"));
  if (!UUID.test(pickup)) return { ok: false, error: "failed" };
  if (signer.length < 2 || signer.length > 80) return { ok: false, error: "signer" };
  if (!(sig instanceof File) || sig.size === 0 || sig.size > 1_000_000)
    return { ok: false, error: "signature" };
  const bytes = new Uint8Array(await sig.arrayBuffer());
  if (imageType(bytes) !== "image/png") return { ok: false, error: "signature" };
  const supabase = await supabaseServer();
  const path = `${pickup}/${crypto.randomUUID()}.png`;
  const up = await supabase.storage
    .from("pickup-signatures")
    .upload(path, bytes, { contentType: "image/png", upsert: false });
  if (up.error) return { ok: false, error: "not_yours" };
  const gps =
    Number.isFinite(lat) && Number.isFinite(lng) && accuracy > 0 ? { lat, lng, accuracy } : null;
  const { error } = await supabase.rpc("rider_complete_pickup", {
    p_pickup: pickup,
    p_signer_name: signer,
    p_signature_path: path,
    ...gpsArgs(gps),
  });
  if (error) return { ok: false, error: pickupErrorFrom(error.message) };
  revalidatePath("/rider");
  return { ok: true };
}
