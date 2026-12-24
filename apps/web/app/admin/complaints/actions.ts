"use server";

import { redirect } from "next/navigation";
import { isOutcome } from "../../../lib/public/complaints";
import { supabaseServer } from "../../../lib/supabase/server";
import { UUID } from "../../../lib/shared/format";

const back = (p: Record<string, string>): never =>
  redirect(`/admin/complaints?${new URLSearchParams(p).toString()}`);
const failed = (m: string) =>
  m.includes("AMOUNT_REQUIRED")
    ? "amount"
    : m.includes("AMOUNT_OVER_CAP")
      ? "cap"
      : m.includes("NO_AMOUNT")
        ? "no_amount"
        : m.includes("ONLY")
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
  const amount = rupeesToMinor(form.get("amount"));
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("resolve_dispute", {
    p_dispute: id,
    p_outcome: outcome,
    p_note: note,
    p_amount_minor: amount,
  });
  if (error) back({ error: failed(error.message) });
  back({ ok: "resolved" });
}

/** Whole rupees typed by staff to paisa, or null when empty. */
function rupeesToMinor(v: FormDataEntryValue | null): number | null {
  const s = String(v ?? "").replace(/[,\s]/g, "");
  if (s === "") return null;
  return /^[0-9]{1,9}$/.test(s) && Number(s) > 0 ? Number(s) * 100 : -1;
}

const packBack = (id: string, p: Record<string, string>): never =>
  redirect(`/admin/complaints/${id}?${new URLSearchParams(p).toString()}`);

/** Second person approves compensation above Rs 5,000 (maker-checker). */
export async function approveCompensation(form: FormData): Promise<void> {
  const id = String(form.get("dispute") ?? "");
  const comp = String(form.get("comp") ?? "");
  if (!UUID.test(id) || !UUID.test(comp)) back({ error: "failed" });
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc("approve_compensation", { p_comp: comp });
  if (error) packBack(id, { error: failed(error.message) });
  packBack(id, data === "ok" || data === "posted" ? { ok: "approved" } : { error: String(data) });
}

/** Decide a seller's appeal; final. Someone other than the first resolver must decide. */
export async function decideAppeal(form: FormData): Promise<void> {
  const id = String(form.get("dispute") ?? "");
  const outcome = String(form.get("outcome") ?? "");
  const note = String(form.get("note") ?? "").trim();
  if (!UUID.test(id) || !isOutcome(outcome)) back({ error: "failed" });
  const amount = rupeesToMinor(form.get("amount"));
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc("decide_appeal", {
    p_dispute: id,
    p_outcome: outcome,
    p_note: note,
    p_amount_minor: amount,
  });
  if (error) packBack(id, { error: failed(error.message) });
  packBack(id, data === "ok" ? { ok: "appeal" } : { error: String(data) });
}

/** T-548: close a buyer report from /track with a note (admin, finance, hub manager; 2FA). */
export async function closeProblemReport(form: FormData): Promise<void> {
  const id = String(form.get("report") ?? "");
  const note = String(form.get("note") ?? "").trim();
  if (!UUID.test(id)) back({ error: "failed" });
  if (note.length < 5 || note.length > 1000) back({ error: "reason" });
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("close_parcel_problem", { p_report: id, p_note: note });
  if (error)
    back({
      error: error.message.includes("ONLY")
        ? "not_allowed"
        : error.message.includes("NOT_OPEN")
          ? "closed"
          : "failed",
    });
  back({ ok: "report_closed" });
}
