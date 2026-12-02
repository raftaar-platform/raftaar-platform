"use server";

import { redirect } from "next/navigation";
import { isOutcome } from "../../../lib/complaints";
import { supabaseServer } from "../../../lib/supabase/server";

const UUID = /^[0-9a-f-]{36}$/;
const back = (p: Record<string, string>): never =>
  redirect(`/admin/complaints?${new URLSearchParams(p).toString()}`);
const failed = (m: string) =>
  m.includes("ONLY")
    ? "not_allowed"
    : m.includes("NOT_OPEN") || m.includes("CLOSED")
      ? "closed"
      : "failed";

/** Take an open complaint into review (admin or finance with 2FA). */
export async function takeComplaint(form: FormData): Promise<void> {
  const id = String(form.get("dispute") ?? "");
  if (!UUID.test(id)) back({ error: "failed" });
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("review_dispute", { p_dispute: id });
  if (error) back({ error: failed(error.message) });
  back({ ok: "review" });
}

/** Reply to the seller inside the complaint. */
export async function replyComplaint(form: FormData): Promise<void> {
  const id = String(form.get("dispute") ?? "");
  const note = String(form.get("note") ?? "").trim();
  if (!UUID.test(id) || note.length < 1 || note.length > 2000) back({ error: "note" });
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("add_dispute_note", { p_dispute: id, p_note: note });
  if (error) back({ error: failed(error.message) });
  back({ ok: "note" });
}

/** Close with an outcome and a note the seller will read. Money is settled separately by finance. */
export async function resolveComplaint(form: FormData): Promise<void> {
  const id = String(form.get("dispute") ?? "");
  const outcome = String(form.get("outcome") ?? "");
  const note = String(form.get("note") ?? "").trim();
  if (!UUID.test(id) || !isOutcome(outcome)) back({ error: "failed" });
  if (note.length < 5 || note.length > 2000) back({ error: "reason" });
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("resolve_dispute", {
    p_dispute: id,
    p_outcome: outcome,
    p_note: note,
  });
  if (error) back({ error: failed(error.message) });
  back({ ok: "resolved" });
}
