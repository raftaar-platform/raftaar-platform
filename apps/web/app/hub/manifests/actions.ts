"use server";

import { revalidatePath } from "next/cache";
import {
  driverPhone,
  type ManifestError,
  manifestError,
  normalVehicle,
} from "../../../lib/hub/manifests";
import { supabaseServer } from "../../../lib/supabase/server";
import { UUID } from "../../../lib/shared/format";

export type ManifestResult =
  { readonly ok: true } | { readonly ok: false; readonly error: ManifestError };
const fail = (error: ManifestError): ManifestResult => ({ ok: false, error });

async function run(fn: string, args: Record<string, unknown>): Promise<ManifestResult> {
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc(fn, args);
  if (error) return fail(manifestError(error.message));
  revalidatePath("/hub/manifests");
  return { ok: true };
}

export async function newManifest(
  corridor: string,
  vehicle: string,
  driver: string,
  phone: string,
): Promise<ManifestResult> {
  if (!UUID.test(corridor)) return fail("corridor");
  const v = normalVehicle(typeof vehicle === "string" ? vehicle : "");
  if (!v) return fail("vehicle");
  const p = driverPhone(typeof phone === "string" ? phone : "");
  if (p === false) return fail("phone");
  const name = typeof driver === "string" ? driver.trim().slice(0, 80) : "";
  return run("create_manifest", {
    p_corridor: corridor,
    p_vehicle: v,
    p_driver_name: name || null,
    p_driver_phone: p,
  });
}

export async function addCrate(manifest: string, crate: string): Promise<ManifestResult> {
  if (!UUID.test(manifest) || !UUID.test(crate)) return fail("not_found");
  return run("add_crate_to_manifest", { p_manifest: manifest, p_crate: crate });
}

export async function lockManifest(manifest: string): Promise<ManifestResult> {
  if (!UUID.test(manifest)) return fail("not_found");
  return run("lock_manifest", { p_manifest: manifest });
}

export type HandoverIssue =
  | { readonly ok: true; readonly token: string; readonly code: string }
  | { readonly ok: false; readonly error: ManifestError };

/** Conductor link + code for one manifest (T-133). The code is shown once to the staff. */
export async function issueHandover(manifest: string): Promise<HandoverIssue> {
  if (!UUID.test(manifest)) return { ok: false, error: "not_found" };
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc("issue_manifest_handover", { p_manifest: manifest });
  if (error) return { ok: false, error: manifestError(error.message) };
  const o = (data ?? {}) as { token?: unknown; code?: unknown };
  if (typeof o.token !== "string" || typeof o.code !== "string")
    return { ok: false, error: "failed" };
  revalidatePath("/hub/manifests");
  return { ok: true, token: o.token, code: o.code };
}

const CARRIER_RESULTS: Record<string, string> = {
  locked: "This manifest has left already.",
  contract_not_active: "This contract is not active.",
  other_corridor: "This contract is for another route.",
  trip_amount: "A per-trip contract needs the agreed amount; other contracts take none.",
  not_found: "Not found.",
};

/** Tie a draft manifest to the carrier contract it travels under (T-149). Amount in whole rupees. */
export async function setCarrier(
  manifest: string,
  contract: string,
  tripRupees: string,
): Promise<string | null> {
  if (!UUID.test(manifest) || !UUID.test(contract)) return "Choose a contract.";
  const s = tripRupees.replace(/[,\s]/g, "");
  const amount = s === "" ? null : /^\d{1,7}$/.test(s) ? Number(s) * 100 : -1;
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc("set_manifest_carrier", {
    p_manifest: manifest,
    p_contract: contract,
    p_trip_amount_minor: amount,
  });
  if (error) return "Could not save. Try again.";
  revalidatePath("/hub/manifests");
  return data === "ok" ? null : (CARRIER_RESULTS[String(data)] ?? "Could not save. Try again.");
}

const BILTY_RESULTS: Record<string, string> = {
  arrived: "This bus has arrived already.",
  bilty: "Bilty: 3 to 30 letters, digits, / or -.",
  not_found: "Not found.",
};

/** The bus or truck company's bilty number for a manifest (T-156). */
export async function setBilty(manifest: string, bilty: string): Promise<string | null> {
  if (!UUID.test(manifest)) return "Not found.";
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc("set_manifest_bilty", {
    p_manifest: manifest,
    p_bilty: bilty,
  });
  if (error) return "Could not save. Try again.";
  revalidatePath("/hub/manifests");
  return data === "ok" ? null : (BILTY_RESULTS[String(data)] ?? "Could not save. Try again.");
}
