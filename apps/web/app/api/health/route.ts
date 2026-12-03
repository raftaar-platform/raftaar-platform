import { NextResponse } from "next/server";
import { supabaseServer } from "../../../lib/supabase/server";

export const dynamic = "force-dynamic";

/**
 * Health probe for uptime monitors (T-150). 200 when the site and the database answer,
 * 503 otherwise. Shows no data, keys or versions; safe to call from anywhere.
 */
export async function GET(): Promise<NextResponse> {
  const started = Date.now();
  let db = false;
  try {
    const supabase = await supabaseServer();
    const { data, error } = await supabase.rpc("health_check");
    db = !error && (data as { db?: unknown } | null)?.db === true;
  } catch {
    db = false;
  }
  return NextResponse.json(
    { ok: db, db, ms: Date.now() - started },
    { status: db ? 200 : 503, headers: { "Cache-Control": "no-store" } },
  );
}
