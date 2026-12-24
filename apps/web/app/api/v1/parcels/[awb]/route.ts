import { NextResponse } from "next/server";
import { apiError, bearer, unauthorized } from "../../../../../lib/api/v1";
import { supabaseServer } from "../../../../../lib/supabase/server";

export const dynamic = "force-dynamic";

/** GET /api/v1/parcels/{awb} — state and history of the seller's own parcel (T-302). */
export async function GET(
  req: Request,
  { params }: { params: Promise<{ awb: string }> },
): Promise<NextResponse> {
  const key = bearer(req);
  if (!key) return unauthorized();
  const { awb } = await params;
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc("api_get_parcel", { p_key: key, p_awb: awb });
  if (error) return apiError(error.message);
  return NextResponse.json(data);
}
