"use server";

import { createClient } from "@supabase/supabase-js";
import {
  type BidResult,
  isBoardToken,
  parseBidResult,
  pkLocalToIso,
  rupeesToMinor,
} from "../../../lib/hub/load-board";
import { SUPABASE_URL, supabaseKey } from "../../../lib/supabase/config";
import { UUID } from "../../../lib/shared/format";

/** A verified carrier places or changes a bid (no sign-in; the link is checked in the database). */
export async function submitBid(
  token: string,
  load: string,
  rupees: string,
  etaLocal: string,
): Promise<BidResult> {
  if (!isBoardToken(token) || !UUID.test(load)) return "invalid";
  const price = rupeesToMinor(typeof rupees === "string" ? rupees : "");
  if (price === null) return "price";
  const eta = pkLocalToIso(typeof etaLocal === "string" ? etaLocal : "");
  if (eta === null) return "eta";
  try {
    const supabase = createClient(SUPABASE_URL, supabaseKey(), { auth: { persistSession: false } });
    const { data, error } = await supabase.rpc("submit_freight_bid", {
      p_token: token,
      p_load: load,
      p_price_minor: price,
      p_arrive_eta: eta,
    });
    return error ? "invalid" : parseBidResult(data);
  } catch {
    return "invalid";
  }
}
