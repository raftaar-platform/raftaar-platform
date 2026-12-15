"use server";

import { revalidatePath } from "next/cache";
import {
  driverPhone,
  type ManifestError,
  manifestError,
  normalVehicle,
} from "../../../lib/manifests";
import { supabaseServer } from "../../../lib/supabase/server";

const UUID = /^[0-9a-f-]{36}$/;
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
