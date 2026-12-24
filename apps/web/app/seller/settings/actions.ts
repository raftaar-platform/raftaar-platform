"use server";

import { payoutAccountInput, pkMobile } from "@raftaar/schemas";
import { redirect } from "next/navigation";
import { type SettingsError, settingsErrorFrom } from "../../../lib/staff/settings-data";
import { supabaseServer } from "../../../lib/supabase/server";

const langOf = (form: FormData) => (form.get("lang") === "en" ? "en" : "ur");

function back(form: FormData, extra: { error?: SettingsError; ok?: "pickup" | "payout" }): never {
  const p = new URLSearchParams({ lang: langOf(form) });
  if (extra.error) p.set("error", extra.error);
  if (extra.ok) p.set("ok", extra.ok);
  redirect(`/seller/settings?${p.toString()}`);
}

/** Pickup address and phone (approved sellers; the database checks and audits). */
export async function savePickup(form: FormData): Promise<void> {
  const address = String(form.get("address") ?? "").trim();
  if (address.length < 5 || address.length > 500) back(form, { error: "address" });
  const phone = pkMobile.safeParse(String(form.get("phone") ?? ""));
  if (!phone.success) back(form, { error: "phone" });
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("update_pickup_details", {
    p_address: address,
    p_phone: phone.data,
  });
  if (error) back(form, { error: settingsErrorFrom(error.message) });
  back(form, { ok: "pickup" });
}

/** New payout account: payouts pause until an admin approves it (FL-02, set_seller_payout_account). */
export async function changePayout(form: FormData): Promise<void> {
  const parsed = payoutAccountInput.safeParse({
    method: form.get("method"),
    title: form.get("title"),
    bank: form.get("bank") || undefined,
    number: form.get("number"),
  });
  if (!parsed.success) back(form, { error: "payout" });
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("set_seller_payout_account", {
    p_method: parsed.data.method,
    p_title: parsed.data.title,
    p_bank: parsed.data.bank ?? null,
    p_number: parsed.data.number,
  });
  if (error) back(form, { error: settingsErrorFrom(error.message) });
  back(form, { ok: "payout" });
}
