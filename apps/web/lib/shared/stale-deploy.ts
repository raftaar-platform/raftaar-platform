/**
 * T-169: when a new version of the site goes live while a page is open, the old page's buttons
 * (server actions) no longer match the server. Next.js then throws instead of saving. We detect
 * that case and reload the page once, so the person gets the new version instead of an error.
 */
const STALE_PATTERNS = [
  /failed to find server action/i,
  /server action .* was not found/i,
  /an unexpected response was received from the server/i,
  /loading chunk [\w-]+ failed/i,
  /chunkloaderror/i,
  /failed to fetch dynamically imported module/i,
];

export function isStaleDeployError(err: unknown): boolean {
  const msg =
    err instanceof Error ? `${err.name} ${err.message}` : typeof err === "string" ? err : "";
  return STALE_PATTERNS.some((p) => p.test(msg));
}

/** Reload at most once per page within 30 seconds, so a real bug cannot loop. */
export const RELOAD_KEY = "rx-stale-reload";

export function shouldAutoReload(lastReloadAt: number | null, now: number): boolean {
  return lastReloadAt === null || now - lastReloadAt > 30_000;
}
