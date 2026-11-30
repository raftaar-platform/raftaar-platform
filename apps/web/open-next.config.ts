import { defineCloudflareConfig } from "@opennextjs/cloudflare";

// Defaults: no incremental cache store yet (pages are rebuilt on deploy). Add R2 caching later if needed.
export default defineCloudflareConfig();
