"use server";

import { createClient } from "@supabase/supabase-js";
import {
  type ConfirmResult,
  conductorPhone,
  isHandoverToken,
  parseConfirm,
} from "../../../lib/hub/handover";
import { SUPABASE_URL, supabaseKey } from "../../../lib/supabase/config";

/** Conductor confirms the handover (no sign-in; the code and link are checked in the database). */
export async function confirmHandover(
  token: string,
  code: string,
  name: string,
  phone: string,
): Promise<ConfirmResult> {
  if (!isHandoverToken(token)) return "not_found";
  const p = conductorPhone(typeof phone === "string" ? phone : "");
  if (p === false) return "phone";
  const c = typeof code === "string" ? code.replace(/\D/g, "").slice(0, 6) : "";
  try {
    const supabase = createClient(SUPABASE_URL, supabaseKey(), { auth: { persistSession: false } });
    const { data, error } = await supabase.rpc("partner_confirm_handover", {
      p_token: token,
      p_code: c,
      p_name: typeof name === "string" ? name.trim().slice(0, 80) : "",
      p_phone: p,
    });
    return error ? "not_found" : parseConfirm(data);
  } catch {
    return "not_found";
  }
}
