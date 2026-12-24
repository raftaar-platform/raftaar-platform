"use server";

import { revalidatePath } from "next/cache";
import { type OfferError, offerErrorFrom } from "../../lib/carrier/route-offers";
import { UUID } from "../../lib/shared/format";
import { supabaseServer } from "../../lib/supabase/server";

export type AcceptResult =
  { readonly ok: true } | { readonly ok: false; readonly error: OfferError };

export async function acceptOffer(offer: string): Promise<AcceptResult> {
  if (!UUID.test(offer)) return { ok: false, error: "failed" };
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("accept_route_offer", { p_offer: offer });
  if (error) return { ok: false, error: offerErrorFrom(error.message) };
  revalidatePath("/carrier");
  return { ok: true };
}
