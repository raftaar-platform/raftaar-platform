/**
 * Supabase settings. The project URL is not a secret. The publishable key is designed to be
 * public (row-level security decides what it can read), but by repository rule (CLAUDE.md) no key
 * is written into source files: it comes from the SUPABASE_PUBLISHABLE_KEY setting of the
 * Cloudflare Worker (set from a GitHub secret at deploy time) or from apps/web/.dev.vars locally.
 */
export const SUPABASE_URL = "https://uurgtecyndrotvfzczkv.supabase.co";

export function supabaseKey(): string {
  const key = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!key) throw new Error("SUPABASE_PUBLISHABLE_KEY is not set");
  return key;
}
