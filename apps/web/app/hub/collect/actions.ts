"use server";

import { revalidatePath } from "next/cache";
import { isValidAwb } from "@raftaar/domain";
import { pickedFile } from "../../../components/ui/PhotoPick";
import { type CollectResult, parseCollect } from "../../../lib/rider/collection";
import { imageType } from "../../../lib/rider/rider";
import { supabaseServer } from "../../../lib/supabase/server";
import { UUID } from "../../../lib/shared/format";

export async function sendCollectionCode(
  node: string,
  awb: string,
): Promise<{ ok: boolean; emailed?: boolean }> {
  if (!UUID.test(node) || !isValidAwb(awb)) return { ok: false };
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc("ready_for_collection", { p_node: node, p_awb: awb });
  if (error) return { ok: false };
  revalidatePath("/hub/collect");
  return { ok: true, emailed: (data as { emailed?: boolean } | null)?.emailed === true };
}

/** Upload the handover photo, then hand over against the buyer's code. */
export async function collectParcel(form: FormData): Promise<CollectResult> {
  const node = String(form.get("node") ?? "");
  const parcel = String(form.get("parcel") ?? "");
  const awb = String(form.get("awb") ?? "");
  const code = String(form.get("code") ?? "")
    .replace(/\D/g, "")
    .slice(0, 6);
  const name = String(form.get("receiver") ?? "")
    .trim()
    .slice(0, 80);
  if (!UUID.test(node) || !UUID.test(parcel) || !isValidAwb(awb)) return "failed";
  if (name.length < 2) return "name";
  const photo = pickedFile(form, "photo");
  if (!photo || photo.size === 0 || photo.size > 5_000_000) return "photo";
  const bytes = new Uint8Array(await photo.arrayBuffer());
  const type = imageType(bytes);
  if (!type) return "photo";
  const supabase = await supabaseServer();
  const path = `${parcel}/${crypto.randomUUID()}.${type === "image/png" ? "png" : "jpg"}`;
  const up = await supabase.storage
    .from("pod-photos")
    .upload(path, bytes, { contentType: type, upsert: false });
  if (up.error) return "photo";
  const { data, error } = await supabase.rpc("collect_at_counter", {
    p_node: node,
    p_awb: awb,
    p_code: code,
    p_receiver_name: name,
    p_photo_path: path,
  });
  if (error) return "failed";
  const r = parseCollect(data);
  if (r === "ok") revalidatePath("/hub/collect");
  return r;
}
