/**
 * Where a person goes after signing in: only seller pages (T-116) or the customer
 * home-pickup pages (T-122) or a careers application, never another site.
 */
export function safeSellerNext(v: unknown): string {
  const s = typeof v === "string" ? v : "";
  return /^\/(seller|send|apply|careers)(\/[a-z0-9-]+)*$/.test(s) ? s : "";
}
