import { NextResponse, type NextRequest } from "next/server";
import { homePath } from "../../lib/home-route";
import { supabaseServer } from "../../lib/supabase/server";

/** "My account" (T-116): sends a signed-in person to their own start page, others to login. */
export async function GET(req: NextRequest) {
  const supabase = await supabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const lang = req.nextUrl.searchParams.get("lang") === "en" ? "en" : "ur";
  const to = user ? await homePath(supabase) : "/login";
  const res = NextResponse.redirect(new URL(`${to}?lang=${lang}`, req.nextUrl.origin));
  res.headers.set("Cache-Control", "no-store");
  return res;
}
