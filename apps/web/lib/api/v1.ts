/**
 * Public booking API v1 (T-302, ADR 0039): shared helpers for the route handlers.
 * The database does the checking (key, rate limit, booking rules); this maps its answers to HTTP.
 */
import { NextResponse } from "next/server";

/** Bearer key from the Authorization header, or "" when missing. */
export function bearer(req: Request): string {
  const h = req.headers.get("authorization") ?? "";
  const m = /^Bearer\s+(\S+)$/i.exec(h.trim());
  return m?.[1] ?? "";
}

const STATUS: Record<string, number> = {
  API_KEY_INVALID: 401,
  SELLER_NOT_APPROVED: 403,
  NOT_FOUND: 404,
  RATE_LIMITED: 429,
};

/** First word of a database error (e.g. "COD_OVER_LIMIT:500000" → "COD_OVER_LIMIT"). */
export const errorCode = (message: string): string =>
  (/^[A-Z][A-Z0-9_]+/.exec(message.trim())?.[0] ?? "ERROR").slice(0, 40);

export function apiError(message: string): NextResponse {
  const code = errorCode(message);
  const status = STATUS[code] ?? (code === "ERROR" ? 500 : 422);
  const res = NextResponse.json({ error: { code } }, { status });
  if (status === 429) res.headers.set("Retry-After", "60");
  return res;
}

export const unauthorized = (): NextResponse =>
  NextResponse.json({ error: { code: "API_KEY_INVALID" } }, { status: 401 });
