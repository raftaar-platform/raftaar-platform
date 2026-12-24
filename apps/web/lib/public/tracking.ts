import type { ParcelState, Service } from "@raftaar/domain";
import { createClient } from "@supabase/supabase-js";
import { SUPABASE_URL, supabaseKey } from "../supabase/config";

export type TrackResult =
  | {
      readonly found: true;
      readonly awb: string;
      readonly state: ParcelState;
      readonly origin_city: string | null;
      readonly destination_city: string | null;
      readonly delivered_at: string | null;
      /** T-545: service type, for the expected-day estimate before pickup. */
      readonly service?: Service | null;
      /** T-520: promised delivery date (YYYY-MM-DD) once picked up, and whether the fee was credited for lateness. */
      readonly promised_on?: string | null;
      readonly late_credited?: boolean;
      /** Bus or truck leg (T-156), once the parcel is on a manifest. */
      readonly linehaul?: {
        readonly bilty: string | null;
        readonly carrier: string | null;
        readonly status: string;
      } | null;
      readonly events: readonly {
        readonly state: ParcelState;
        readonly at: string;
        readonly city: string | null;
      }[];
    }
  | { readonly found: false; readonly error?: "INVALID_AWB" | "RATE_LIMITED" | "UNAVAILABLE" };

/** Public lookup through track_parcel (T-068): safe fields only, rate limited in the database. */
export async function trackParcel(awb: string): Promise<TrackResult> {
  try {
    const supabase = createClient(SUPABASE_URL, supabaseKey(), {
      auth: { persistSession: false },
    });
    const { data, error } = await supabase.rpc("track_parcel", { p_awb: awb });
    if (error || !data) return { found: false, error: "UNAVAILABLE" };
    return data as TrackResult;
  } catch {
    return { found: false, error: "UNAVAILABLE" };
  }
}
