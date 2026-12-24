"use server";

import { revalidatePath } from "next/cache";
import { pickedFile } from "../../components/ui/PhotoPick";
import { type HubPhotoError, hubPhotoError } from "../../lib/hub/hub-photos";
import { imageType } from "../../lib/rider/rider";
import { UUID } from "../../lib/shared/format";
import { supabaseServer } from "../../lib/supabase/server";

export type HubPhotoResult =
  { readonly ok: true } | { readonly ok: false; readonly error: HubPhotoError };

/** T-546: upload a hub photo into the node's folder, then link it to an incident or a count. */
export async function addHubPhoto(form: FormData): Promise<HubPhotoResult> {
  const node = String(form.get("node") ?? "");
  const subject = String(form.get("subject") ?? "");
  const ref = String(form.get("ref") ?? "");
  if (!UUID.test(node) || (subject !== "incident" && subject !== "count")) {
    return { ok: false, error: "failed" };
  }
  if (subject === "incident" ? !/^\d{1,18}$/.test(ref) : !UUID.test(ref)) {
    return { ok: false, error: "failed" };
  }
  const photo = pickedFile(form, "photo");
  if (!photo || photo.size === 0 || photo.size > 5_000_000) return { ok: false, error: "photo" };
  const bytes = new Uint8Array(await photo.arrayBuffer());
  const type = imageType(bytes);
  if (!type) return { ok: false, error: "photo" };
  const supabase = await supabaseServer();
  const path = `${node}/${crypto.randomUUID()}.${type === "image/png" ? "png" : "jpg"}`;
  const up = await supabase.storage
    .from("hub-photos")
    .upload(path, bytes, { contentType: type, upsert: false });
  if (up.error) return { ok: false, error: "not_staff" };
  const { error } = await supabase.rpc("add_hub_photo", {
    p_node: node,
    p_subject: subject,
    p_ref: ref,
    p_path: path,
  });
  if (error) return { ok: false, error: hubPhotoError(error.message) };
  revalidatePath(subject === "incident" ? "/hub/incidents" : "/hub/count");
  return { ok: true };
}
