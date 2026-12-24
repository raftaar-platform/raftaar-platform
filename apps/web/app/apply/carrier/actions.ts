"use server";

import { pkMobile } from "@raftaar/schemas";
import { revalidatePath } from "next/cache";
import {
  type CarrierError,
  carrierErrorFrom,
  cnicLast4,
  isTravelMode,
  travelDays,
} from "../../../lib/public/carrier-apply";
import { supabaseServer } from "../../../lib/supabase/server";
import { UUID } from "../../../lib/shared/format";

export interface CarrierApplyState {
  readonly error: CarrierError | null;
  readonly ok?: boolean;
}

/** A traveller applies to carry parcels between two cities (T-300). The database checks again. */
export async function applyAsCarrier(
  _prev: CarrierApplyState,
  form: FormData,
): Promise<CarrierApplyState> {
  const name = String(form.get("name") ?? "").trim();
  const phone = pkMobile.safeParse(String(form.get("phone") ?? ""));
  const from = String(form.get("from") ?? "");
  const to = String(form.get("to") ?? "");
  const days = travelDays(form.getAll("days"));
  const mode = form.get("mode");
  const cnic = cnicLast4(form.get("cnic"));
  if (name.length < 2 || name.length > 120) return { error: "name" };
  if (!phone.success) return { error: "phone" };
  if (!UUID.test(from) || !UUID.test(to) || from === to) return { error: "route" };
  if (days.length === 0) return { error: "days" };
  if (!isTravelMode(mode)) return { error: "mode" };
  if (!cnic) return { error: "cnic" };
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("apply_as_community_carrier", {
    p_full_name: name,
    p_phone: phone.data,
    p_from_city: from,
    p_to_city: to,
    p_days: days,
    p_mode: mode,
    p_cnic_last4: cnic,
  });
  if (error) return { error: carrierErrorFrom(error.message) };
  revalidatePath("/apply/carrier");
  return { error: null, ok: true };
}
