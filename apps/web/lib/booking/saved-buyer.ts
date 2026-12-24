"use server";

import { pkMobile } from "@raftaar/schemas";
import { supabaseServer } from "../supabase/server";
import { UUID } from "../shared/format";

export interface SavedBuyer {
  readonly name: string;
  readonly address: string;
  readonly city: string;
}

/**
 * T-541: name, address and city from the caller's own last parcel to this phone. A seller sees
 * only their own parcels; a counter agent (node given) only walk-in parcels booked at that counter.
 */
export async function lookupSavedBuyer(phone: string, node?: string): Promise<SavedBuyer | null> {
  const p = pkMobile.safeParse(phone);
  if (!p.success) return null;
  if (node !== undefined && !UUID.test(node)) return null;
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc("recent_recipient", {
    p_phone: p.data,
    p_node: node ?? null,
  });
  if (error || !data) return null;
  const d = data as { name?: unknown; address?: unknown; city?: unknown };
  if (typeof d.name !== "string" || typeof d.address !== "string" || typeof d.city !== "string")
    return null;
  return { name: d.name, address: d.address, city: d.city };
}
