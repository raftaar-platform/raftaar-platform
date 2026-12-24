"use server";

import { revalidatePath } from "next/cache";
import { requireVerifiedStaff } from "../../../lib/staff/staff-auth";
import { supabaseServer } from "../../../lib/supabase/server";
import { UUID } from "../../../lib/shared/format";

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

const MSG: Record<string, string> = {
  ADMIN_ONLY: "Only an admin can change rates.",
  DRAFT_EXISTS: "There is already a draft. Activate or delete it first.",
  NAME: "Give the new list a name of 3-120 characters.",
  NOT_FOUND: "Rate list not found.",
  not_found: "Not found.",
  not_draft: "Only a draft can be changed.",
  in_use: "Parcels were booked with this list; it cannot be deleted.",
  base: "Price must be a whole rupee amount up to Rs 100,000.",
  extra: "Extra-kg price must be a whole rupee amount up to Rs 100,000.",
  cod_bps: "COD fee must be 0-20%.",
  cod_min: "COD minimum must be Rs 0-10,000.",
};
const message = (m: string) =>
  MSG[Object.keys(MSG).find((k) => m.includes(k)) ?? ""] ?? "Could not save. Try again.";

/** Copy a list into a new draft. Copying a retired list is how a rollback starts (T-145). */
export async function cloneRuleSet(form: FormData): Promise<PricingResult> {
  const id = String(form.get("source") ?? "");
  if (!UUID.test(id)) return { ok: false, message: "Unknown rate list" };
  const supabase = await supabaseServer();
  await requireVerifiedStaff(supabase, "/admin/pricing");
  const { error } = await supabase.rpc("clone_rule_set", {
    p_source: id,
    p_name: String(form.get("name") ?? "").trim(),
    p_note: String(form.get("note") ?? "").trim() || null,
  });
  if (error) return { ok: false, message: message(error.message) };
  revalidatePath("/admin/pricing");
  return { ok: true };
}

const rupees = (v: FormDataEntryValue | null) => {
  const s = String(v ?? "").replace(/[,\s]/g, "");
  return /^\d{1,6}$/.test(s) ? Number(s) * 100 : -1;
};

/** Edit one row of a draft. Prices are typed in whole rupees; COD fee in percent. */
export async function updateDraftRate(form: FormData): Promise<PricingResult> {
  const id = String(form.get("rate") ?? "");
  if (!UUID.test(id)) return { ok: false, message: "Unknown row" };
  const pct = Number(String(form.get("cod_pct") ?? "").replace(",", "."));
  const supabase = await supabaseServer();
  await requireVerifiedStaff(supabase, "/admin/pricing");
  const { data, error } = await supabase.rpc("update_draft_rate", {
    p_rate: id,
    p_base_minor: rupees(form.get("base")),
    p_per_extra_kg_minor: rupees(form.get("per_kg")),
    p_cod_fee_bps: Number.isFinite(pct) ? Math.round(pct * 100) : -1,
    p_cod_fee_min_minor: rupees(form.get("cod_min")),
  });
  if (error) return { ok: false, message: message(error.message) };
  if (data !== "ok") return { ok: false, message: message(String(data)) };
  revalidatePath("/admin/pricing");
  return { ok: true };
}

export async function deleteDraft(id: string): Promise<PricingResult> {
  if (!UUID.test(id)) return { ok: false, message: "Unknown rate list" };
  const supabase = await supabaseServer();
  await requireVerifiedStaff(supabase, "/admin/pricing");
  const { data, error } = await supabase.rpc("delete_draft_rule_set", { p_rule_set: id });
  if (error) return { ok: false, message: message(error.message) };
  if (data !== "ok") return { ok: false, message: message(String(data)) };
  revalidatePath("/admin/pricing");
  return { ok: true };
}

export interface PreviewRow {
  readonly tier: string;
  readonly service: string;
  readonly weightG: number;
  readonly priceMinor: number | null;
  readonly liveMinor: number | null;
}

/** Sample prices of a list against the live list (before tax). */
export async function previewRuleSet(id: string): Promise<PreviewRow[] | null> {
  if (!UUID.test(id)) return null;
  const supabase = await supabaseServer();
  await requireVerifiedStaff(supabase, "/admin/pricing");
  const { data, error } = await supabase.rpc("preview_rule_set", { p_rule_set: id });
  if (error || !Array.isArray(data)) return null;
  const n = (v: unknown) => (v === null || v === undefined ? null : Number(v));
  return (data as Record<string, unknown>[]).map((r) => ({
    tier: String(r.tier),
    service: String(r.service),
    weightG: Number(r.weight_g),
    priceMinor: n(r.price_minor),
    liveMinor: n(r.live_minor),
  }));
}
