"use server";

import { pkMobile } from "@raftaar/schemas";
import { revalidatePath } from "next/cache";
import {
  cnicLast4,
  isPartnerKind,
  type PartnerError,
  partnerErrorFrom,
} from "../../lib/public/partner-apply";
import { supabaseServer } from "../../lib/supabase/server";
import { UUID } from "../../lib/shared/format";

export interface PartnerState {
  readonly error: PartnerError | null;
}

/** Outlet or hub partner application (T-127 / T-128). The database checks everything again. */
export async function applyAsPartner(_prev: PartnerState, form: FormData): Promise<PartnerState> {
  const kind = form.get("kind");
  const s = (k: string) => String(form.get(k) ?? "").trim();
  const phone = pkMobile.safeParse(s("phone"));
  const last4 = cnicLast4(form.get("cnic"));
  const area = Number(s("area"));
  const staff = Number(s("staff"));
  if (!isPartnerKind(kind)) return { error: "failed" };
  if (s("business").length < 2 || s("contact").length < 2) return { error: "name" };
  if (!phone.success) return { error: "phone" };
  if (!UUID.test(s("city"))) return { error: "city" };
  if (s("address").length < 10) return { error: "address" };
  if (!last4) return { error: "cnic" };
  if (
    kind === "hub" &&
    (!Number.isInteger(area) || area < 50 || !Number.isInteger(staff) || staff < 1)
  )
    return { error: "space" };
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("apply_as_partner", {
    p_kind: kind,
    p_business: s("business"),
    p_contact: s("contact"),
    p_phone: phone.data,
    p_city: s("city"),
    p_address: s("address"),
    p_cnic_last4: last4,
    p_area_sqft: kind === "hub" ? area : null,
    p_staff: kind === "hub" ? staff : null,
    p_note: s("note") || null,
  });
  if (error) return { error: partnerErrorFrom(error.message) };
  revalidatePath(`/apply/${kind}`);
  return { error: null };
}
