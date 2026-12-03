"use server";

import { isValidAwb } from "@raftaar/domain";
import { revalidatePath } from "next/cache";
import { parseOutcomes, type SyncOutcome, validEvents } from "../../lib/outbox";
import { type DeliverError, deliverErrorFrom, imageType, isFailReason } from "../../lib/rider";
import { supabaseServer } from "../../lib/supabase/server";

const UUID = /^[0-9a-f-]{36}$/;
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

/** Records a failed attempt with its reason. */
export async function attemptFailed(
  awb: string,
  reason: string,
  gps: { lat: number; lng: number; accuracy: number } | null,
): Promise<RiderResult> {
  if (!isValidAwb(awb) || !isFailReason(reason)) return { ok: false, error: "failed" };
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("rider_attempt_failed", {
    p_awb: awb,
    p_reason: reason,
    p_lat: gps?.lat ?? null,
    p_lng: gps?.lng ?? null,
    p_accuracy_m: gps ? Math.round(gps.accuracy * 10) / 10 : null,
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
