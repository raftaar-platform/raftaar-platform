import { NextResponse } from "next/server";
import { apiError, bearer, unauthorized } from "../../../../lib/api/v1";
import { supabaseServer } from "../../../../lib/supabase/server";

export const dynamic = "force-dynamic";

/** POST /api/v1/parcels — book a parcel with a seller API key (T-302, docs/api/v1.md). */
export async function POST(req: Request): Promise<NextResponse> {
  const key = bearer(req);
  if (!key) return unauthorized();
  const raw = await req.text().catch(() => "");
  if (raw.length > 8000)
    return NextResponse.json({ error: { code: "BODY_TOO_LARGE" } }, { status: 413 });
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: { code: "BODY_NOT_JSON" } }, { status: 400 });
  }
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc("api_book_parcel", { p_key: key, p_body: body });
  if (error) return apiError(error.message);
  const out = data as { repeat?: boolean };
  return NextResponse.json(data, { status: out.repeat ? 200 : 201 });
}
