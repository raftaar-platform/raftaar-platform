import { describe, expect, it } from "vitest";
import { hubMode, showsDesk, workflowsFor } from "./hub-mode";

describe("hubMode", () => {
  it("picks the mode from the node type", () => {
    expect(hubMode("city_hub")).toBe("station");
    expect(hubMode("gateway")).toBe("gateway");
    expect(hubMode("outlet")).toBe("counter");
    expect(hubMode("franchise_outlet")).toBe("counter");
    expect(hubMode("warehouse")).toBe("warehouse");
  });
  it("falls back to station for an unknown or missing type", () => {
    expect(hubMode(undefined)).toBe("station");
    expect(hubMode("something_new")).toBe("station");
  });
});

describe("workflowsFor", () => {
  it("gives a station receive, dispatch and cash", () => {
    const ids = workflowsFor("station")
      .filter((w) => w.ready)
      .map((w) => w.id);
    expect(ids).toEqual([
      "receive",
      "dispatch",
      "cash",
      "zones",
      "returns",
      "count",
      "collect",
      "crate",
      "manifest",
      "incidents",
    ]);
  });
  it("gives a gateway crating and manifest, without rider dispatch", () => {
    const ids = workflowsFor("gateway").map((w) => w.id);
    expect(ids).toContain("crate");
    expect(ids).toContain("manifest");
    expect(ids).not.toContain("dispatch");
  });
  it("marks unfinished screens with their task", () => {
    for (const m of ["station", "gateway", "counter", "warehouse"] as const)
      for (const w of workflowsFor(m)) if (!w.ready) expect(w.task).toMatch(/^T-\d+$/);
  });
  it("shows the desk on hubs but not at counters", () => {
    expect(showsDesk("station")).toBe(true);
    expect(showsDesk("gateway")).toBe(true);
    expect(showsDesk("counter")).toBe(false);
  });
});
