"use server";

import { revalidatePath } from "next/cache";
import { type IncidentError, incidentError } from "../../../lib/hub/incidents";
import { supabaseServer } from "../../../lib/supabase/server";

export type IncidentResult =
  { readonly ok: true } | { readonly ok: false; readonly error: IncidentError };

export async function resolveIncident(id: number, note: string): Promise<IncidentResult> {
  const text = typeof note === "string" ? note.trim().slice(0, 500) : "";
  if (!Number.isSafeInteger(id) || id <= 0) return { ok: false, error: "failed" };
  if (text.length < 5) return { ok: false, error: "note" };
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("resolve_linehaul_exception", { p_id: id, p_note: text });
  if (error) return { ok: false, error: incidentError(error.message) };
  revalidatePath("/hub/incidents");
  return { ok: true };
}
