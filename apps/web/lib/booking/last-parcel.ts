/** T-549: weight and declared value from the seller's own last parcel, to pre-fill a booking. */
import type { supabaseServer } from "../supabase/server";

type Client = Awaited<ReturnType<typeof supabaseServer>>;

export interface LastParcelDefaults {
  /** Kilograms as the form shows them, e.g. "0.5". */
  readonly weightKg: string;
  /** Whole rupees, or "" when the last parcel had none. */
  readonly declared: string;
}

/** Formats stored grams and paisa for the booking form. Pure. */
export function lastParcelDefaults(row: {
  readonly weight_grams: number;
  readonly declared_value_minor: number;
}): LastParcelDefaults {
  const kg = Math.round(row.weight_grams) / 1000;
  const rupees = Math.floor(row.declared_value_minor / 100);
  return { weightKg: String(kg), declared: rupees > 0 ? String(rupees) : "" };
}

/** Reads the seller's newest parcel (RLS limits it to their own); null when there is none. */
export async function loadLastParcelDefaults(
  supabase: Client,
  seller: string,
): Promise<LastParcelDefaults | null> {
  const { data } = await supabase
    .from("parcels")
    .select("weight_grams, declared_value_minor")
    .eq("seller_id", seller)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!data || typeof data.weight_grams !== "number") return null;
  return lastParcelDefaults({
    weight_grams: data.weight_grams,
    declared_value_minor: Number(data.declared_value_minor ?? 0),
  });
}
