"use server";

import { pkMobile } from "@raftaar/schemas";
import { revalidatePath } from "next/cache";
import {
  type WalkerError,
  cnicLast4,
  hoursFrom,
  pinFrom,
  radiusFrom,
  walkerErrorFrom,
  workDays,
} from "../../../lib/public/walker-apply";
import { supabaseServer } from "../../../lib/supabase/server";
import { UUID } from "../../../lib/shared/format";

export interface WalkerApplyState {
  readonly error: WalkerError | null;
  readonly ok?: boolean;
}

/** A nearby resident applies to deliver on foot (T-577). The database checks again. */
export async function applyAsWalker(
  _prev: WalkerApplyState,
  form: FormData,
): Promise<WalkerApplyState> {
  const name = String(form.get("name") ?? "").trim();
  const phone = pkMobile.safeParse(String(form.get("phone") ?? ""));
  const city = String(form.get("city") ?? "");
  const area = String(form.get("area") ?? "").trim();
  const pin = pinFrom(form.get("lat"), form.get("lng"));
  const radius = radiusFrom(form.get("radius"));
  const days = workDays(form.getAll("days"));
  const hours = hoursFrom(form.get("from"), form.get("to"));
  const cnic = cnicLast4(form.get("cnic"));
  if (name.length < 2 || name.length > 120) return { error: "name" };
  if (!phone.success) return { error: "phone" };
  if (!UUID.test(city)) return { error: "city" };
  if (area.length < 2 || area.length > 80) return { error: "area" };
  if (pin === "bad") return { error: "pin" };
  if (radius === null) return { error: "radius" };
  if (days.length === 0) return { error: "days" };
  if (!hours) return { error: "hours" };
  if (!cnic) return { error: "cnic" };
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("apply_as_walker", {
    p_full_name: name,
    p_phone: phone.data,
    p_city: city,
    p_area: area,
    p_lat: pin?.lat ?? null,
    p_lng: pin?.lng ?? null,
    p_radius_m: radius,
    p_days: days,
    p_from_hour: hours.from,
    p_to_hour: hours.to,
    p_cnic_last4: cnic,
  });
  if (error) return { error: walkerErrorFrom(error.message) };
  revalidatePath("/apply/walker");
  return { error: null, ok: true };
}
