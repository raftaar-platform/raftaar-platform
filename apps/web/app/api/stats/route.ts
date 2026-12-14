import { createClient } from "@supabase/supabase-js";
import { SUPABASE_URL, supabaseKey } from "../../../lib/supabase/config";

export const dynamic = "force-dynamic";

/** Public website stats (T-167): only the delivered-parcel count. Cached at the edge for 5 minutes. */
export async function GET(): Promise<Response> {
  let delivered: number | null = null;
  try {
    const db = createClient(SUPABASE_URL, supabaseKey(), { auth: { persistSession: false } });
    const { data, error } = await db.rpc("public_delivery_count");
    if (!error && typeof data === "number") delivered = data;
  } catch {
    delivered = null;
  }
  return Response.json(
    { delivered },
    { headers: { "cache-control": "public, max-age=60, s-maxage=300" } },
  );
}
