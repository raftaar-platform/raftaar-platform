import { describe, expect, it } from "vitest";
import { parseJobsOverview, queueHealth } from "./jobs-admin";

describe("jobs overview", () => {
  it("parses and judges health", () => {
    const o = parseJobsOverview({
      counts: { DONE: 12, QUEUED: 1 },
      oldest_queued: "2026-12-03T10:00:00Z",
      dead: [
        {
          id: 4,
          topic: "parcel.booked",
          handler: "private.x",
          attempts: 5,
          last_error: "DOWN",
          finished_at: "t",
        },
        { id: "x" },
      ],
    });
    expect(o.counts).toEqual({ QUEUED: 1, RUNNING: 0, DONE: 12, DEAD: 0 });
    expect(o.dead).toHaveLength(1);
    expect(queueHealth(o, new Date("2026-12-03T10:01:00Z"))).toBe("ok");
    expect(queueHealth(o, new Date("2026-12-03T10:10:00Z"))).toBe("late");
    expect(queueHealth({ ...o, counts: { ...o.counts, DEAD: 1 } }, new Date())).toBe("dead");
    expect(parseJobsOverview(null).dead).toEqual([]);
  });
});
