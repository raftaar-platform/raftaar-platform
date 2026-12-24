import { describe, expect, it } from "vitest";
import { isStaleDeployError, shouldAutoReload } from "./stale-deploy";

describe("isStaleDeployError", () => {
  it("recognises errors from an old page after a new release", () => {
    expect(isStaleDeployError(new Error('Failed to find Server Action "abc123".'))).toBe(true);
    expect(
      isStaleDeployError(new Error("An unexpected response was received from the server.")),
    ).toBe(true);
    const chunk = new Error("Loading chunk 123 failed.");
    chunk.name = "ChunkLoadError";
    expect(isStaleDeployError(chunk)).toBe(true);
  });
  it("leaves real errors alone", () => {
    expect(isStaleDeployError(new Error("SUPABASE_PUBLISHABLE_KEY is not set"))).toBe(false);
    expect(isStaleDeployError(null)).toBe(false);
  });
});

describe("shouldAutoReload", () => {
  it("reloads once, not in a loop", () => {
    expect(shouldAutoReload(null, 1000)).toBe(true);
    expect(shouldAutoReload(1000, 5000)).toBe(false);
    expect(shouldAutoReload(1000, 40_000)).toBe(true);
  });
});
