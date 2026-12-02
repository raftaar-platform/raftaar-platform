"use server";

import { isValidAwb } from "@raftaar/domain";
import { redirect } from "next/navigation";
import { type ComplaintError, complaintErrorFrom, isCategory } from "../../../lib/complaints";
import { supabaseServer } from "../../../lib/supabase/server";

const UUID = /^[0-9a-f-]{36}$/;

function back(form: FormData, extra: { error?: ComplaintError; ok?: "opened" | "note" }): never {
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
  const { error } = await supabase.rpc("add_dispute_note", { p_dispute: id, p_note: note });
  if (error) back(form, { error: complaintErrorFrom(error.message) });
  back(form, { ok: "note" });
}
