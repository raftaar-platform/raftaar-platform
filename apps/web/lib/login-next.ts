/** Where a seller goes after signing in: only seller pages, never another site (T-116). */
export function safeSellerNext(v: unknown): string {
  const s = typeof v === "string" ? v : "";
  return /^\/seller(\/[a-z0-9-]+)*$/.test(s) ? s : "";
}
