import { type NextRequest, NextResponse } from "next/server";

/**
 * T-163: www.raftaarexpress.pk is sent permanently to raftaarexpress.pk with the same path,
 * so there is one address (SEO audit item 3) and one certificate name for browsers to check.
 * http → https is Cloudflare's "Always Use HTTPS" (an edge setting, so no redirect loop here).
 */
const HOST = "raftaarexpress.pk";

export function proxy(req: NextRequest) {
  const host = (req.headers.get("host") ?? "").toLowerCase().split(":")[0] ?? "";
  if (host !== `www.${HOST}`) return NextResponse.next();
  return NextResponse.redirect(
    new URL(req.nextUrl.pathname + req.nextUrl.search, `https://${HOST}`),
    308,
  );
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
