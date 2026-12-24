"use server";

import { pkMobile } from "@raftaar/schemas";
import { revalidatePath } from "next/cache";
import {
  type ApplyError,
  applyErrorFrom,
  isDocKind,
  isVehicle,
  needsExpiry,
  sniffDoc,
} from "../../../lib/public/rider-apply";
import { supabaseServer } from "../../../lib/supabase/server";
import { UUID } from "../../../lib/shared/format";

const MAX_BYTES = 5 * 1024 * 1024;

export interface ApplyState {
  readonly error: ApplyError | null;
  readonly ok?: boolean;
}

/** Step 2: the rider's details (T-126). Creates an inactive rider; the database checks again. */
export async function applyAsRider(_prev: ApplyState, form: FormData): Promise<ApplyState> {
  const name = String(form.get("name") ?? "").trim();
  const phone = pkMobile.safeParse(String(form.get("phone") ?? ""));
  const city = String(form.get("city") ?? "");
  const vehicle = form.get("vehicle");
  if (name.length < 2 || name.length > 120) return { error: "name" };
  if (!phone.success) return { error: "phone" };
  if (!UUID.test(city)) return { error: "city" };
  if (!isVehicle(vehicle)) return { error: "vehicle" };
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("apply_as_rider", {
    p_full_name: name,
    p_phone: phone.data,
    p_city: city,
    p_vehicle: vehicle,
  });
  if (error) return { error: applyErrorFrom(error.message) };
  revalidatePath("/apply/rider");
  return { error: null, ok: true };
}

/** Step 3: one document into the private rider-docs bucket under <rider id>/, then recorded. */
export async function uploadRiderDoc(_prev: ApplyState, form: FormData): Promise<ApplyState> {
  const kind = form.get("kind");
  const file = form.get("file");
  const expiry = String(form.get("expiry") ?? "");
  if (!isDocKind(kind) || !(file instanceof File) || file.size < 1 || file.size > MAX_BYTES)
    return { error: "file" };
  if (needsExpiry(kind) && !/^\d{4}-\d{2}-\d{2}$/.test(expiry)) return { error: "expiry" };
  const bytes = new Uint8Array(await file.arrayBuffer());
  const type = sniffDoc(bytes);
  if (!type) return { error: "file" };
  const supabase = await supabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "signin" };
  const ext = type === "application/pdf" ? "pdf" : type === "image/png" ? "png" : "jpg";
  const path = `${user.id}/${kind}/${crypto.randomUUID()}.${ext}`;
  const { error: up } = await supabase.storage
    .from("rider-docs")
    .upload(path, bytes, { contentType: type, upsert: false });
  if (up) return { error: "file" };
  const { error } = await supabase.rpc("submit_rider_document", {
    p_kind: kind,
    p_file_path: path,
    p_last4: null,
    p_expires_on: needsExpiry(kind) ? expiry : null,
  });
  if (error) return { error: applyErrorFrom(error.message) };
  revalidatePath("/apply/rider");
  return { error: null, ok: true };
}
