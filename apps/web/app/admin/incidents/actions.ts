"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { supabaseServer } from "../../../lib/supabase/server";
import { UUID } from "../../../lib/shared/format";

const KINDS = ["LOST", "DAMAGED", "ACCIDENT", "THEFT", "COD_SHORTAGE", "OTHER"];
const done = (r: string): never => {
  revalidatePath("/admin/incidents");
  redirect(`/admin/incidents?r=${encodeURIComponent(r)}`);
};

async function call(fn: string, args: Record<string, unknown>): Promise<never> {
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc(fn, args);
  if (error)
    return done(
      error.message.includes("NOT_ALLOWED") || error.message.includes("ONLY")
        ? "not_allowed"
        : "failed",
    );
  return done(typeof data === "string" ? data : "ok");
}

export async function reportIncident(form: FormData): Promise<void> {
  const kind = String(form.get("kind") ?? "");
  const sev = Number(form.get("severity"));
  const node = String(form.get("node") ?? "");
  const desc = String(form.get("description") ?? "").trim();
  if (!KINDS.includes(kind) || ![1, 2, 3, 4].includes(sev) || !UUID.test(node)) done("failed");
  if (desc.length < 10 || desc.length > 2000) done("description");
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("report_incident", {
    p_kind: kind,
    p_severity: sev,
    p_description: desc,
    p_node: node,
  });
  done(error ? (error.message.includes("ONLY") ? "not_allowed" : "failed") : "reported");
}

export async function takeIncident(form: FormData): Promise<void> {
  const id = String(form.get("id") ?? "");
  if (!UUID.test(id)) done("failed");
  await call("take_incident", { p_incident: id });
}

export async function noteIncident(form: FormData): Promise<void> {
  const id = String(form.get("id") ?? "");
  if (!UUID.test(id)) done("failed");
  await call("add_incident_note", {
    p_incident: id,
    p_note: String(form.get("note") ?? "").trim(),
  });
}

export async function closeIncident(form: FormData): Promise<void> {
  const id = String(form.get("id") ?? "");
  if (!UUID.test(id)) done("failed");
  await call("close_incident", { p_incident: id, p_note: String(form.get("note") ?? "").trim() });
}
