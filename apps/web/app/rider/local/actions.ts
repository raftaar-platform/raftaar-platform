"use server";

import { revalidatePath } from "next/cache";
import { supabaseServer } from "../../../lib/supabase/server";
import { UUID } from "../../../lib/shared/format";

async function rpc(fn: string, args: Record<string, unknown>): Promise<string> {
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc(fn, args);
  revalidatePath("/rider/local");
  return error ? "failed" : String(data ?? "failed").toLowerCase();
}

export async function respondOffer(id: string, accept: boolean): Promise<string> {
  if (!UUID.test(id)) return "failed";
  return rpc("respond_local_offer", { p_offer: id, p_accept: accept });
}

export async function pickedUp(id: string): Promise<string> {
  if (!UUID.test(id)) return "failed";
  return rpc("local_job_picked_up", { p_job: id });
}

export async function delivered(
  id: string,
  code: string,
  lat: number | null,
  lng: number | null,
): Promise<string> {
  if (!UUID.test(id)) return "failed";
  if (lat === null || lng === null) return "location";
  return rpc("local_job_delivered", {
    p_job: id,
    p_code: code.replace(/\D/g, "").slice(0, 4),
    p_lat: lat,
    p_lng: lng,
  });
}
