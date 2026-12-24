"use server";

import { pkMobile } from "@raftaar/schemas";
import { revalidatePath } from "next/cache";
import { kgToGrams, rupeesToMinor } from "../../../../lib/booking/booking";
import { type EditError, editErrorFrom } from "../../../../lib/booking/edit-parcel";
import { supabaseServer } from "../../../../lib/supabase/server";
import { UUID } from "../../../../lib/shared/format";

export type EditResult =
  | { readonly ok: true; readonly totalMinor?: number }
  | { readonly ok: false; readonly error: EditError };

const AWB = /^RE[A-Z]{2}[0-9]{10}$/;
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export async function saveEdit(form: FormData): Promise<EditResult> {
  const awb = String(form.get("awb") ?? "");
  const version = Number(form.get("version"));
  const name = String(form.get("name") ?? "").trim();
  const phone = pkMobile.safeParse(String(form.get("phone") ?? ""));
  const email = String(form.get("email") ?? "").trim();
  const address = String(form.get("address") ?? "").trim();
  const city = String(form.get("city") ?? "");
  const grams = kgToGrams(form.get("weight"));
  const cod = rupeesToMinor(form.get("cod"));
  const declared = rupeesToMinor(form.get("declared"));
  if (!AWB.test(awb) || !Number.isInteger(version)) return { ok: false, error: "not_found" };
  if (name.length < 2 || name.length > 120) return { ok: false, error: "name" };
  if (!phone.success) return { ok: false, error: "phone" };
  if (email && !EMAIL.test(email)) return { ok: false, error: "email" };
  if (address.length < 5 || address.length > 500) return { ok: false, error: "address" };
  if (!UUID.test(city)) return { ok: false, error: "city" };
  if (grams === null) return { ok: false, error: "weight" };
  if (cod === null || declared === null) return { ok: false, error: "amount" };
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc("seller_edit_parcel", {
    p_awb: awb,
    p_expected_version: version,
    p_receiver_name: name,
    p_receiver_phone: phone.data,
    p_receiver_address: address,
    p_receiver_city: city,
    p_weight_g: grams,
    p_cod_minor: cod,
    p_declared_minor: declared,
    p_receiver_email: email || null,
  });
  revalidatePath(`/seller/parcels/${awb}`);
  if (error) return { ok: false, error: editErrorFrom(error.message) };
  return { ok: true, totalMinor: Number((data as { total_minor?: number }).total_minor ?? 0) };
}

export async function restoreVersion(form: FormData): Promise<EditResult> {
  const awb = String(form.get("awb") ?? "");
  const version = Number(form.get("version"));
  const no = Number(form.get("no"));
  if (!AWB.test(awb) || !Number.isInteger(version) || !Number.isInteger(no))
    return { ok: false, error: "not_found" };
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("seller_restore_parcel_version", {
    p_awb: awb,
    p_version_no: no,
    p_expected_version: version,
  });
  revalidatePath(`/seller/parcels/${awb}`);
  return error ? { ok: false, error: editErrorFrom(error.message) } : { ok: true };
}

export async function cancelParcel(form: FormData): Promise<EditResult> {
  const awb = String(form.get("awb") ?? "");
  const reason = String(form.get("reason") ?? "").trim();
  if (!AWB.test(awb)) return { ok: false, error: "not_found" };
  if (reason.length < 3 || reason.length > 300) return { ok: false, error: "reason" };
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("seller_cancel_parcel", { p_awb: awb, p_reason: reason });
  revalidatePath(`/seller/parcels/${awb}`);
  revalidatePath("/seller/parcels");
  return error ? { ok: false, error: editErrorFrom(error.message) } : { ok: true };
}
