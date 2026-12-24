/**
 * "What we shipped this week" on /newsroom (T-534; founder: keep news updates flowing).
 * Every merged pull request carries a "## Public update" and a "## Public update (Urdu)" section
 * written for the public (CONTRIBUTING). Each production deploy saves the latest merged pull
 * requests (scripts/ci/product-updates.mjs) and the newsroom shows those sections. Only merged ones count (a founder merges them), text is
 * shown as text, and links only to our own site.
 */
export interface UpdateText {
  readonly headline: string;
  readonly hook: string;
  readonly bullets: readonly string[];
  readonly cta: { readonly label: string; readonly href: string } | null;
}

export interface ProductUpdate {
  readonly id: number;
  readonly mergedAt: string;
  readonly en: UpdateText;
  readonly ur: UpdateText | null;
}

const SITE = "https://raftaarexpress.pk";

/** The body of one "## <title>" section, up to the next "## " heading. */
function section(body: string, title: string): string | null {
  const lines = body.replace(/\r\n/g, "\n").split("\n");
  const start = lines.findIndex((l) => l.trim() === `## ${title}`);
  if (start < 0) return null;
  const out: string[] = [];
  for (const l of lines.slice(start + 1)) {
    if (l.startsWith("## ") || l.startsWith("🤖")) break;
    out.push(l);
  }
  return out.join("\n");
}

const field = (text: string, name: string): string => {
  const m = new RegExp(`^${name}:\\s*(.+)$`, "m").exec(text);
  return m?.[1]?.trim() ?? "";
};

/** CTA "Book a pickup at https://raftaarexpress.pk/send" → label + our own link only. */
function cta(raw: string): UpdateText["cta"] {
  const m = /(https:\/\/raftaarexpress\.pk(?:\/[A-Za-z0-9/?=&._-]*)?)/.exec(raw);
  if (!m?.[1]) return null;
  const href = m[1].replace(/[.,]$/, "");
  const label = raw
    .replace(m[1], "")
    .replace(/\s+(at|:)\s*$/i, "")
    .replace(/[:،]\s*$/, "")
    .trim();
  return { label: label || href.replace(SITE, "raftaarexpress.pk"), href };
}

export function parseUpdate(text: string | null): UpdateText | null {
  if (!text) return null;
  const headline = field(text, "Headline");
  if (headline.length < 3) return null;
  const bullets = text
    .split("\n")
    .filter((l) => /^\s*-\s+/.test(l))
    .map((l) => l.replace(/^\s*-\s+/, "").trim())
    .filter(Boolean)
    .slice(0, 5);
  return { headline, hook: field(text, "Hook"), bullets, cta: cta(field(text, "CTA")) };
}

/** From a pull request body to an update, or null if it has no public update. */
export function updateFromPr(pr: {
  readonly number: number;
  readonly merged_at: string | null;
  readonly body: string | null;
}): ProductUpdate | null {
  if (!pr.merged_at || !pr.body) return null;
  const en = parseUpdate(section(pr.body, "Public update"));
  if (!en) return null;
  return {
    id: pr.number,
    mergedAt: pr.merged_at,
    en,
    ur: parseUpdate(section(pr.body, "Public update (Urdu)")),
  };
}

/** Latest merged updates, newest first, from the file the deploy saves (scripts/ci/product-updates.mjs). */
export function latestUpdates(
  prs: readonly { number: number; merged_at: string | null; body: string | null }[],
  limit = 8,
): ProductUpdate[] {
  return prs
    .map(updateFromPr)
    .filter((u): u is ProductUpdate => u !== null)
    .sort((a, b) => b.mergedAt.localeCompare(a.mergedAt))
    .slice(0, limit);
}
