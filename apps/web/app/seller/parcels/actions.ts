"use server";

import { isValidAwb } from "@raftaar/domain";
import { revalidatePath } from "next/cache";
import {
  isPickupDate,
  isSlot,
  type PickupError,
  pickupErrorFrom,
} from "../../../lib/booking/parcels-list";
import { supabaseServer } from "../../../lib/supabase/server";

export type PickupResult =
  { readonly ok: true; readonly ref: string } | { readonly ok: false; readonly error: PickupError };

/** Asks us to collect the chosen parcels. The database checks every rule again. */
export async function requestPickup(input: {
  readonly awbs: readonly string[];
  readonly date: string;
  readonly slot: string;
  readonly note: string;
}): Promise<PickupResult> {
  const awbs = Array.isArray(input.awbs)
    ? input.awbs.filter((a) => typeof a === "string" && isValidAwb(a))
    : [];
  if (awbs.length === 0 || awbs.length > 200) return { ok: false, error: "not_ready" };
  if (!isPickupDate(input.date) || !isSlot(input.slot)) return { ok: false, error: "date" };
  const note = typeof input.note === "string" ? input.note.trim().slice(0, 300) : "";
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc("request_pickup", {
    p_awbs: awbs,
    p_date: input.date,
    p_slot: input.slot,
    p_note: note || null,
  });
  if (error) return { ok: false, error: pickupErrorFrom(error.message) };
  revalidatePath("/seller/parcels");
  return { ok: true, ref: String((data as { ref?: unknown } | null)?.ref ?? "") };
}

/** Cancels a pickup the seller asked for, while it is not yet planned. */
export async function cancelPickup(id: string): Promise<PickupResult> {
  if (typeof id !== "string" || !/^[0-9a-f-]{36}$/.test(id)) return { ok: false, error: "failed" };
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("cancel_pickup", { p_pickup: id });
  if (error) return { ok: false, error: pickupErrorFrom(error.message) };
  revalidatePath("/seller/parcels");
  return { ok: true, ref: "" };
}
