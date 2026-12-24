"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  type DukaanOutcome,
  parseDukaanOutcomes,
  UUID_RE,
  validDukaanEvents,
} from "../../lib/dukaan/dukaan-events";
import { supabaseServer } from "../../lib/supabase/server";

/** Opens the signed-in user's shop (once). The database checks seller ownership. */
export async function createShop(form: FormData): Promise<void> {
  const lang = form.get("lang") === "en" ? "en" : "ur";
  const name = String(form.get("name") ?? "").trim();
  const city = String(form.get("city") ?? "").trim();
  let phone = String(form.get("phone") ?? "").replace(/[\s-]/g, "");
  if (/^03\d{9}$/.test(phone)) phone = `+92${phone.slice(1)}`;
  const seller = String(form.get("seller") ?? "");
  const back = (e: string): never => redirect(`/dukaan?lang=${lang}&error=${e}`);
  if (name.length < 2 || name.length > 80) back("name");
  if (phone && !/^\+92\d{10}$/.test(phone)) back("phone");
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("create_my_shop", {
    p_name: name,
    p_city: city || null,
    p_phone: phone || null,
    p_seller: UUID_RE.test(seller) ? seller : null,
  });
  if (error && !/SHOP_EXISTS/.test(error.message)) back("failed");
  revalidatePath("/dukaan");
  redirect(`/dukaan?lang=${lang}`);
}

/** Sends queued phone events. Returns one outcome per event the server finished. */
export async function syncDukaan(
  raw: unknown,
): Promise<{ readonly ok: boolean; readonly outcomes: DukaanOutcome[] }> {
  const events = validDukaanEvents(raw);
  if (!events) return { ok: false, outcomes: [] };
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc("shop_sync", { p_events: events });
  if (error) return { ok: false, outcomes: [] };
  return { ok: true, outcomes: parseDukaanOutcomes(data) };
}
