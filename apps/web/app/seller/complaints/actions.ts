"use server";

import { isValidAwb } from "@raftaar/domain";
import { redirect } from "next/navigation";
import { pickedFile } from "../../../components/ui/PhotoPick";
import {
  appealErrorFrom,
  type ComplaintError,
  complaintErrorFrom,
  isCategory,
} from "../../../lib/public/complaints";
import { imageType } from "../../../lib/rider/rider";
import { supabaseServer } from "../../../lib/supabase/server";
import { UUID } from "../../../lib/shared/format";

function back(
  form: FormData,
  extra: { error?: ComplaintError; ok?: "opened" | "note" | "appealed" },
): never {
  const p = new URLSearchParams({ lang: form.get("lang") === "en" ? "en" : "ur" });
  if (extra.error) p.set("error", extra.error);
  if (extra.ok) p.set("ok", extra.ok);
  redirect(`/seller/complaints?${p.toString()}`);
}

/** Opens a complaint on one of the seller's parcels (the database checks ownership and duplicates). */
export async function openComplaint(form: FormData): Promise<void> {
  const awb = String(form.get("awb") ?? "")
    .trim()
    .toUpperCase();
  const category = String(form.get("category") ?? "");
  const description = String(form.get("description") ?? "").trim();
  if (!isValidAwb(awb)) back(form, { error: "awb" });
  if (!isCategory(category)) back(form, { error: "category" });
  if (description.length < 10 || description.length > 2000) back(form, { error: "description" });
  const supabase = await supabaseServer();
  // Row security returns the parcel only if it belongs to this seller.
  const { data: parcel } = await supabase.from("parcels").select("id").eq("awb", awb).maybeSingle();
  if (!parcel) back(form, { error: "not_found" });
  const { error } = await supabase.rpc("open_dispute", {
    p_parcel: parcel.id,
    p_category: category,
    p_description: description,
  });
  if (error) back(form, { error: complaintErrorFrom(error.message) });
  back(form, { ok: "opened" });
}

/** Adds a message to an open complaint. */
export async function addComplaintNote(form: FormData): Promise<void> {
  const id = String(form.get("dispute") ?? "");
  const note = String(form.get("note") ?? "").trim();
  if (!UUID.test(id)) back(form, { error: "failed" });
  if (note.length < 1 || note.length > 2000) back(form, { error: "note" });
  const supabase = await supabaseServer();
  let path: string | null = null;
  const photo = pickedFile(form, "evidence");
  if (photo && photo.size > 0) {
    if (photo.size > 5_000_000) back(form, { error: "photo" });
    const bytes = new Uint8Array(await photo.arrayBuffer());
    const type = imageType(bytes);
    if (!type) back(form, { error: "photo" });
    path = `${id}/${crypto.randomUUID()}.${type === "image/png" ? "png" : "jpg"}`;
    const up = await supabase.storage
      .from("dispute-evidence")
      .upload(path, bytes, { contentType: type ?? "image/jpeg", upsert: false });
    if (up.error) back(form, { error: "photo" });
  }
  const { error } = await supabase.rpc("add_dispute_note", {
    p_dispute: id,
    p_note: note,
    p_evidence_path: path,
  });
  if (error) back(form, { error: complaintErrorFrom(error.message) });
  back(form, { ok: "note" });
}

/** One appeal within 7 days of the decision (T-141, ADR 0027). */
export async function appealComplaint(form: FormData): Promise<void> {
  const id = String(form.get("dispute") ?? "");
  const reason = String(form.get("reason") ?? "").trim();
  if (!UUID.test(id)) back(form, { error: "failed" });
  if (reason.length < 10 || reason.length > 2000) back(form, { error: "appeal_reason" });
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc("appeal_dispute", { p_dispute: id, p_reason: reason });
  if (error) back(form, { error: complaintErrorFrom(error.message) });
  const e = appealErrorFrom(data);
  if (e) back(form, { error: e });
  back(form, { ok: "appealed" });
}
