"use server";

import { revalidatePath } from "next/cache";
import { keywordList } from "../../../lib/hub/hub-sort";
import { supabaseServer } from "../../../lib/supabase/server";
import { UUID } from "../../../lib/shared/format";

export type ZoneResult = {
  readonly ok: boolean;
  readonly error?: "manager" | "name" | "rider" | "failed";
};

export async function saveZone(form: FormData): Promise<ZoneResult> {
  const node = String(form.get("node") ?? "");
  const id = String(form.get("id") ?? "");
  const name = String(form.get("name") ?? "").trim();
  const rider = String(form.get("rider") ?? "");
  if (!UUID.test(node)) return { ok: false, error: "failed" };
  if (name.length < 2 || name.length > 60) return { ok: false, error: "name" };
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("save_delivery_zone", {
    p_node: node,
    p_id: UUID.test(id) ? id : null,
    p_name: name,
    p_keywords: keywordList(String(form.get("keywords") ?? "")),
    p_usual_rider: UUID.test(rider) ? rider : null,
    p_active: form.get("active") === "on",
  });
  if (error) {
    const m = error.message;
    return {
      ok: false,
      error: m.includes("NOT_HUB_MANAGER")
        ? "manager"
        : m.includes("RIDER_NOT_AT")
          ? "rider"
          : m.includes("ZONE_NAME")
            ? "name"
            : "failed",
    };
  }
  revalidatePath("/hub/zones");
  revalidatePath("/hub");
  return { ok: true };
}
