"use server";

import { createClient } from "@supabase/supabase-js";
import {
  cleanLandmark,
  isBuyerToken,
  isCancelReason,
  type LinkError,
  linkErrorFrom,
  pinOk,
} from "../../../lib/public/buyer-link";
import { SUPABASE_URL, supabaseKey } from "../../../lib/supabase/config";

export type BuyerResult = { readonly ok: true } | { readonly ok: false; readonly error: LinkError };

/** The buyer has no account: these calls run as anonymous; the token is the only key. */
const anon = () => createClient(SUPABASE_URL, supabaseKey(), { auth: { persistSession: false } });

export async function confirmOrder(form: FormData): Promise<BuyerResult> {
  const token = form.get("token");
  if (!isBuyerToken(token)) return { ok: false, error: "invalid" };
  const lat = Number(form.get("lat"));
  const lng = Number(form.get("lng"));
  const accuracy = Number(form.get("accuracy"));
  const pin = form.get("lat") ? { lat, lng, accuracy } : null;
  if (pin && !pinOk(pin)) return { ok: false, error: "pin_accuracy" };
  const { error } = await anon().rpc("buyer_link_confirm", {
    p_token: token,
    p_lat: pin?.lat ?? null,
    p_lng: pin?.lng ?? null,
    p_accuracy_m: pin?.accuracy ?? null,
    p_landmark: cleanLandmark(String(form.get("landmark") ?? "")),
  });
  return error ? { ok: false, error: linkErrorFrom(error.message) } : { ok: true };
}

export async function cancelOrder(form: FormData): Promise<BuyerResult> {
  const token = form.get("token");
  const reason = form.get("reason");
  if (!isBuyerToken(token)) return { ok: false, error: "invalid" };
  if (!isCancelReason(reason)) return { ok: false, error: "other" };
  const { error } = await anon().rpc("buyer_link_cancel", { p_token: token, p_reason: reason });
  return error ? { ok: false, error: linkErrorFrom(error.message) } : { ok: true };
}
