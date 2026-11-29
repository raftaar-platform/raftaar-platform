/**
 * Turns a merged pull request into safe, short video copy.
 *
 * Public videos must never reveal code, schema, file paths, keys or security
 * details (Spec 8.2). Everything that reaches the video goes through `sanitize`.
 */

// A type alias (not an interface) so Remotion can treat it as a props record.
export type ProgressProps = {
  readonly updateNumber: number;
  readonly taskId: string;
  readonly headline: string;
  readonly highlights: readonly string[];
  readonly testsPassed: number;
  readonly dateLabel: string;
  /** Where in the founder's track this video's music starts (seconds). */
  readonly musicStartSeconds: number;
};

export interface MergedPullRequest {
  readonly number: number;
  readonly title: string;
  readonly body: string;
  readonly mergedAt: string;
}

const MAX_HEADLINE = 70;
const MAX_HIGHLIGHT = 64;
const MAX_HIGHLIGHTS = 4;

/** Words that must never appear in public copy. */
const BLOCKED = [
  /secret/i,
  /password/i,
  /token/i,
  /api[ _-]?key/i,
  /service[_ ]role/i,
  /private key/i,
  /\bsql\b/i,
  /\brls\b/i,
  /schema/i,
  /migration/i,
  /security definer/i,
  /vault/i,
  /supabase/i,
  /postgres/i,
  /\bjwt\b/i,
  /exploit/i,
  /vulnerab/i,
  /bypass/i,
];

/** Remove code, paths and markdown noise; return null if the line is unsafe. */
export function sanitize(line: string, max: number): string | null {
  let s = line
    .replace(/`[^`]*`/g, "") // inline code
    .replace(/\[[^\]]*\]\([^)]*\)/g, "") // links
    .replace(/https?:\/\/\S+/g, "")
    .replace(/(?:^|\s)[\w.-]*\/[\w./-]+/g, " ") // file paths
    .replace(/\b[a-z]+_[a-z_]+\b/g, "") // snake_case identifiers
    .replace(/[*_#>]/g, "")
    .replace(/^\s*[-+]\s*/, "")
    .replace(/\s{2,}/g, " ")
    .trim();
  if (s.length < 8) return null;
  if (BLOCKED.some((re) => re.test(s))) return null;
  if (s.length > max) s = s.slice(0, max - 1).replace(/\s+\S*$/, "") + "…";
  return s;
}

/**
 * Sections of "The Final Mile" (founder's custom track, 2:53) that suit a 16 s cut:
 * the calm opening build and the two high-energy stretches. Videos rotate through
 * them so consecutive posts don't sound the same.
 */
export const MUSIC_STARTS_SECONDS = [0, 50, 115, 60, 125, 135] as const;

export function musicStartFor(updateNumber: number): number {
  const i =
    ((Math.trunc(updateNumber) % MUSIC_STARTS_SECONDS.length) + MUSIC_STARTS_SECONDS.length) %
    MUSIC_STARTS_SECONDS.length;
  return MUSIC_STARTS_SECONDS[i] ?? 0;
}

const TASK_RE = /\bT-(\d{3})\b/;

/** Plain-language headline from a Conventional Commit style title. */
export function headlineFrom(title: string): string {
  const noPrefix = title
    .replace(/^\w+(\([^)]*\))?!?:\s*/, "")
    .replace(TASK_RE, "")
    .trim();
  const clean = sanitize(noPrefix.replace(/^[-–—\s]+/, ""), MAX_HEADLINE);
  return clean ?? "New progress on the Raftaar platform";
}

/** The "## Public update" section of a PR body: the only text allowed into videos. */
export function publicSection(body: string): string {
  const m = /^##\s*Public update\s*$([\s\S]*?)(?=^##\s|(?![\s\S]))/im.exec(body);
  return m?.[1] ?? "";
}

export function highlightsFrom(body: string): string[] {
  const out: string[] = [];
  let inCode = false;
  for (const raw of publicSection(body).split("\n")) {
    if (raw.trim().startsWith("```")) {
      inCode = !inCode;
      continue;
    }
    if (inCode || !/^\s*[-*]\s+/.test(raw)) continue;
    const s = sanitize(raw, MAX_HIGHLIGHT);
    if (s && !out.includes(s)) out.push(s);
    if (out.length === MAX_HIGHLIGHTS) break;
  }
  return out;
}

/** Optional "Headline: ..." line inside the public section. */
export function publicHeadline(body: string): string | null {
  const m = /^\s*Headline:\s*(.+)$/im.exec(publicSection(body));
  return m?.[1] ? sanitize(m[1], MAX_HEADLINE) : null;
}

const capitalise = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function buildProps(
  pr: MergedPullRequest,
  testsPassed: number,
  updateNumber: number,
): ProgressProps {
  const task = TASK_RE.exec(pr.title)?.[0] ?? TASK_RE.exec(pr.body)?.[0] ?? "Update";
  const date = new Date(pr.mergedAt);
  return {
    updateNumber,
    taskId: task,
    headline: capitalise(publicHeadline(pr.body) ?? headlineFrom(pr.title)),
    highlights: highlightsFrom(pr.body),
    testsPassed,
    dateLabel: date.toLocaleDateString("en-GB", {
      day: "numeric",
      month: "short",
      year: "numeric",
    }),
    musicStartSeconds: musicStartFor(updateNumber),
  };
}
