/** Background jobs admin view (T-070). Pure helpers, tested. */

export interface DeadJob {
  readonly id: number;
  readonly topic: string;
  readonly handler: string;
  readonly attempts: number;
  readonly lastError: string;
  readonly finishedAt: string;
}

export interface JobsOverview {
  readonly counts: Readonly<Record<"QUEUED" | "RUNNING" | "DONE" | "DEAD", number>>;
  readonly oldestQueued: string | null;
  readonly dead: readonly DeadJob[];
}

const rec = (v: unknown): Record<string, unknown> =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
const int = (v: unknown) => (Number.isInteger(Number(v)) ? Number(v) : 0);

export function parseJobsOverview(v: unknown): JobsOverview {
  const o = rec(v);
  const c = rec(o.counts);
  return {
    counts: {
      QUEUED: int(c.QUEUED),
      RUNNING: int(c.RUNNING),
      DONE: int(c.DONE),
      DEAD: int(c.DEAD),
    },
    oldestQueued: typeof o.oldest_queued === "string" ? o.oldest_queued : null,
    dead: (Array.isArray(o.dead) ? o.dead : []).flatMap((x) => {
      const d = rec(x);
      const id = Number(d.id);
      if (!Number.isInteger(id) || id < 1) return [];
      return [
        {
          id,
          topic: String(d.topic ?? ""),
          handler: String(d.handler ?? ""),
          attempts: int(d.attempts),
          lastError: String(d.last_error ?? ""),
          finishedAt: String(d.finished_at ?? ""),
        },
      ];
    }),
  };
}

/** Queue is healthy unless something is dead or the oldest waiting job is over 5 minutes late. */
export function queueHealth(o: JobsOverview, now: Date): "ok" | "late" | "dead" {
  if (o.counts.DEAD > 0) return "dead";
  if (o.oldestQueued && now.getTime() - Date.parse(o.oldestQueued) > 5 * 60_000) return "late";
  return "ok";
}

export const JOB_MESSAGES = {
  retried: "The job is back in the queue and will run within a minute.",
  reason: "Write a short reason (3 to 300 characters).",
  not_dead: "That job is no longer in the dead-letter list.",
  failed: "Could not retry the job. Only admins with two-step sign-in can do this.",
} as const;
