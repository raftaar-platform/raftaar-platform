"use server";

import { revalidatePath } from "next/cache";
import {
  type CrateError,
  crateError,
  normalSeal,
  parseReceive,
  type ReceiveSummary,
} from "../../../lib/hub/crates";
import { scannedAwbs } from "../../../lib/hub/hub";
import { supabaseServer } from "../../../lib/supabase/server";
import { UUID } from "../../../lib/shared/format";

export type CrateResult =
  | { readonly ok: true; readonly awb?: string; readonly summary?: ReceiveSummary }
  | { readonly ok: false; readonly error: CrateError };

const fail = (error: CrateError): CrateResult => ({ ok: false, error });

export async function openCrate(origin: string, destination: string): Promise<CrateResult> {
  if (!UUID.test(origin) || !UUID.test(destination) || origin === destination)
    return fail("failed");
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("create_crate", {
    p_origin: origin,
    p_destination: destination,
  });
  if (error) return fail(crateError(error.message));
  revalidatePath("/hub/crates");
  return { ok: true };
}

export async function addToCrate(crate: string, awb: string): Promise<CrateResult> {
  const { valid } = scannedAwbs(typeof awb === "string" ? awb.slice(0, 40) : "");
  const one = valid[0];
  if (!UUID.test(crate) || !one) return fail("awb_not_found");
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("add_parcel_to_crate", { p_crate: crate, p_awb: one });
  if (error) return fail(crateError(error.message));
  revalidatePath("/hub/crates");
  return { ok: true, awb: one };
}

export async function sealCrate(crate: string, seal: string): Promise<CrateResult> {
  const s = normalSeal(typeof seal === "string" ? seal : "");
  if (!s) return fail("seal");
  if (!UUID.test(crate)) return fail("failed");
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("seal_crate", { p_crate: crate, p_seal_number: s });
  if (error) return fail(crateError(error.message));
  revalidatePath("/hub/crates");
  return { ok: true };
}

export async function receiveCrate(
  crate: string,
  seal: string,
  text: string,
): Promise<CrateResult> {
  const s = normalSeal(typeof seal === "string" ? seal : "");
  if (!s) return fail("seal");
  const { valid } = scannedAwbs(typeof text === "string" ? text.slice(0, 10_000) : "");
  if (!UUID.test(crate) || valid.length > 300) return fail("failed");
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc("receive_crate", {
    p_crate: crate,
    p_seal_number: s,
    p_scanned_awbs: valid,
  });
  if (error) return fail(crateError(error.message));
  revalidatePath("/hub/crates");
  const summary = parseReceive(data);
  return summary ? { ok: true, summary } : fail("failed");
}
