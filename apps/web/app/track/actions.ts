"use server";

import { createClient } from "@supabase/supabase-js";
import { redirect } from "next/navigation";
import { checkAwb } from "../../lib/shared/awb-input";
import {
  isProblemError,
  isProblemReason,
  looksLikePkMobile,
} from "../../lib/public/problem-report";
import { SUPABASE_URL, supabaseKey } from "../../lib/supabase/config";

/** T-548: buyer reports a problem from /track. The database checks the phone and rate-limits. */
export async function reportProblem(form: FormData): Promise<void> {
  const check = checkAwb(String(form.get("awb") ?? ""));
  const lang = form.get("lang") === "ur" ? "ur" : "en";
  const reason = String(form.get("reason") ?? "");
  const note = String(form.get("note") ?? "").trim();
  const phone = String(form.get("phone") ?? "");
  if (!check.ok) redirect(`/track?lang=${lang}`);
  const back = (p: Record<string, string>): never =>
    redirect(`/track?${new URLSearchParams({ awb: check.awb, lang, ...p }).toString()}#problem`);
  if (!isProblemReason(reason)) back({ problem: "BAD_REASON" });
  if (note.length > 500) back({ problem: "NOTE_TOO_LONG" });
  if (!looksLikePkMobile(phone)) back({ problem: "PHONE" });

  const res = await send(check.awb, phone, reason, note);
  if (!res) back({ problem: "UNAVAILABLE" });
  else if (res.ok && res.ref) back({ problem: res.already ? "already" : "sent", ref: res.ref });
  else back({ problem: isProblemError(res.error ?? "") ? (res.error as string) : "UNAVAILABLE" });
}

interface ReportResult {
  readonly ok?: boolean;
  readonly ref?: string;
  readonly already?: boolean;
  readonly error?: string;
}

async function send(
  awb: string,
  phone: string,
  reason: string,
  note: string,
): Promise<ReportResult | null> {
  try {
    const supabase = createClient(SUPABASE_URL, supabaseKey(), { auth: { persistSession: false } });
    const { data, error } = await supabase.rpc("report_parcel_problem", {
      p_awb: awb,
      p_phone: phone,
      p_reason: reason,
      p_note: note || null,
    });
    return error || !data ? null : (data as ReportResult);
  } catch {
    return null;
  }
}
