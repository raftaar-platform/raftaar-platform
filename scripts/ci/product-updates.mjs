/* eslint-env node */
/* global process, console, fetch */
// T-534: before each production build, save the latest merged pull requests (number, merge time,
// body) for the newsroom's "What we shipped lately". Run in the deploy workflow with GH_TOKEN.
// Without a token or network it keeps the file as it is, so builds never fail because of it.
import { writeFileSync } from "node:fs";

const OUT = "apps/web/lib/public/product-updates.data.json";
const token = process.env.GH_TOKEN ?? "";
try {
  const res = await fetch(
    "https://api.github.com/repos/raftaar-platform/raftaar-platform/pulls?state=closed&base=main&sort=updated&direction=desc&per_page=60",
    {
      headers: {
        Accept: "application/vnd.github+json",
        "User-Agent": "raftaar-newsroom",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
    },
  );
  if (!res.ok) throw new Error(`GitHub answered ${res.status}`);
  const prs = (await res.json())
    .filter((p) => p.merged_at && typeof p.body === "string" && p.body.includes("## Public update"))
    .map((p) => ({
      number: p.number,
      merged_at: p.merged_at,
      body: p.body.slice(p.body.indexOf("## Public update")).slice(0, 6000),
    }));
  writeFileSync(OUT, `${JSON.stringify(prs, null, 1)}\n`);
  console.warn(`Saved ${prs.length} public updates.`);
} catch (e) {
  console.warn(`Product updates not refreshed: ${e instanceof Error ? e.message : String(e)}`);
}
