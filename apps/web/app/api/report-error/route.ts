import { NextResponse } from "next/server";
import { supabaseServer } from "../../../lib/supabase/server";

export const dynamic = "force-dynamic";

const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");

/** Error screens report here (T-150). Stores a short, masked message; never stack traces. */
export async function POST(req: Request): Promise<NextResponse> {
  const raw = await req.text().catch(() => "");
  if (raw.length > 2000) return new NextResponse(null, { status: 413 });
  let body: Record<string, unknown> = {};
  try {
    body = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return new NextResponse(null, { status: 400 });
  }
  try {
    const supabase = await supabaseServer();
    await supabase.rpc("log_app_error", {
      p_source: body.digest ? "server" : "client",
      p_path: str(body.path, 200) || "/",
      p_message: str(body.message, 300),
      p_digest: str(body.digest, 64) || null,
    });
  } catch {
    // reporting must never break the error screen
  }
  return new NextResponse(null, { status: 204 });
}
