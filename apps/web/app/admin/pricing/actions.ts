"use server";

import { revalidatePath } from "next/cache";
import { requireVerifiedStaff } from "../../../lib/staff-auth";
import { supabaseServer } from "../../../lib/supabase/server";

const UUID = /^[0-9a-f-]{36}$/;
export type PricingResult = { readonly ok: boolean; readonly message?: string };

/** Activate a DRAFT rate list. The database refuses the admin who created it (maker-checker). */
export async function activateRuleSet(id: string): Promise<PricingResult> {
  if (!UUID.test(id)) return { ok: false, message: "Unknown rate list" };
  const supabase = await supabaseServer();
  await requireVerifiedStaff(supabase, "/admin/pricing");
  const { error } = await supabase.rpc("activate_rule_set", { p_rule_set: id });
  if (error) {
    const m = error.message;
    return {
      ok: false,
      message: m.includes("MAKER_CHECKER")
        ? "You created this list, so a different admin must activate it."
        : m.includes("ADMIN_ONLY")
          ? "Only an admin can activate rates."
          : m.includes("NOT_DRAFT")
            ? "Only a draft can be activated."
            : "Could not activate. Try again.",
    };
  }
  revalidatePath("/admin/pricing");
  return { ok: true };
}

/** Finance or super admin adds a provincial sales tax rule from the official notification. */
export async function addTaxRule(form: FormData): Promise<PricingResult> {
  const supabase = await supabaseServer();
  await requireVerifiedStaff(supabase, "/admin/pricing");
  const province = String(form.get("province") ?? "").trim();
  const percent = Number(String(form.get("percent") ?? "").replace(",", "."));
  const from = String(form.get("from") ?? "");
  const url = String(form.get("source") ?? "").trim();
  const name =
    String(form.get("name") ?? "").trim() || `Sales tax on services (${province || "Pakistan"})`;
  if (!Number.isFinite(percent) || percent < 0 || percent > 50)
    return { ok: false, message: "Rate must be 0–50%." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from)) return { ok: false, message: "Choose the start date." };
  if (!/^https:\/\/\S+$/.test(url))
    return { ok: false, message: "Paste the https link to the official notification." };
  const { error } = await supabase.from("tax_rules").insert({
    country_code: "PK",
    province: province || null,
    name: name.slice(0, 120),
    rate_bps: Math.round(percent * 100),
    effective_from: from,
    source_url: url.slice(0, 500),
    notes:
      String(form.get("notes") ?? "")
        .trim()
        .slice(0, 500) || null,
  });
  if (error) {
    return {
      ok: false,
      message:
        error.code === "42501"
          ? "Only finance or the super admin can add tax rules."
          : "Could not save. Try again.",
    };
  }
  revalidatePath("/admin/pricing");
  return { ok: true };
}
