"use server";

import { revalidatePath } from "next/cache";
import { parseScanResults, type ScanResult, scannedAwbs } from "../../lib/hub/hub";
import { supabaseServer } from "../../lib/supabase/server";
import { UUID } from "../../lib/shared/format";

export type HubResult =
  | { readonly ok: true; readonly rows: readonly ScanResult[] }
  | { readonly ok: false; readonly reason?: string | undefined };

/** Whole-run refusals that the hub screen explains (ADR 0018: rider cash must be settled first). */
const RUN_BLOCKS = ["RIDER_COD_NOT_SETTLED", "RIDER_CASH_LIMIT", "RIDER_NOT_ACTIVE_HERE"] as const;

/** Receive scanned parcels at the hub (the database checks staff, states and hub). */
export async function receiveParcels(node: string, text: string): Promise<HubResult> {
  const { valid } = scannedAwbs(typeof text === "string" ? text.slice(0, 10_000) : "");
  if (!UUID.test(node) || valid.length === 0 || valid.length > 200) return { ok: false };
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc("hub_receive", { p_node: node, p_awbs: valid });
  if (error) return { ok: false };
  revalidatePath("/hub");
  return { ok: true, rows: parseScanResults(data) };
}

/** Hand chosen parcels to a rider for delivery. */
export async function dispatchParcels(
  node: string,
  rider: string,
  awbs: readonly string[],
): Promise<HubResult> {
  const list = Array.isArray(awbs) ? scannedAwbs(awbs.join("\n")).valid : [];
  if (!UUID.test(node) || !UUID.test(rider) || list.length === 0 || list.length > 100)
    return { ok: false };
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc("dispatch_for_delivery", {
    p_node: node,
    p_rider: rider,
    p_awbs: list,
  });
  if (error) return { ok: false, reason: RUN_BLOCKS.find((c) => error.message.startsWith(c)) };
  revalidatePath("/hub");
  return { ok: true, rows: parseScanResults(data) };
}

/** Records the hub's phone call to a buyer (fallback proof when OTP email is not possible). */
export async function recordCall(form: FormData): Promise<{ readonly ok: boolean }> {
  const awbs = scannedAwbs(String(form.get("awb") ?? "")).valid;
  const name = String(form.get("name") ?? "").trim();
  const note = String(form.get("note") ?? "")
    .trim()
    .slice(0, 500);
  const confirmed = form.get("confirmed") === "yes";
  if (awbs.length !== 1 || name.length < 2 || name.length > 120) return { ok: false };
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("record_hub_call", {
    p_awb: awbs[0],
    p_receiver_name: name,
    p_confirmed: confirmed,
    p_note: note || null,
  });
  return { ok: !error };
}
