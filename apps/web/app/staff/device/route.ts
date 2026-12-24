import { NextResponse, type NextRequest } from "next/server";
import {
  DEVICE_COOKIE,
  DEVICE_COOKIE_MAX_AGE,
  isDeviceKey,
  newDeviceKey,
  safeDeviceNext,
} from "../../../lib/staff/staff-device";

/**
 * Gives this browser a device key (T-053) and sends the person back. The page they return to
 * registers the key with the database. httpOnly + secure: page scripts cannot read it.
 */
export function GET(req: NextRequest) {
  const next = safeDeviceNext(req.nextUrl.searchParams.get("next"));
  const res = NextResponse.redirect(new URL(next, req.nextUrl.origin));
  if (!isDeviceKey(req.cookies.get(DEVICE_COOKIE)?.value)) {
    res.cookies.set(DEVICE_COOKIE, newDeviceKey(crypto.getRandomValues(new Uint8Array(32))), {
      httpOnly: true,
      secure: req.nextUrl.protocol === "https:",
      sameSite: "lax",
      path: "/",
      maxAge: DEVICE_COOKIE_MAX_AGE,
    });
  }
  res.headers.set("Cache-Control", "no-store");
  return res;
}
