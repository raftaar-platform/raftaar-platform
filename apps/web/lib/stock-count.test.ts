import { describe, expect, it } from "vitest";
import { countError } from "./stock-count";

describe("countError", () => {
  it("maps refusals", () => {
    expect(countError("NOT_HUB_MANAGER")).toBe("not_manager");
    expect(countError("DAY_ALREADY_CLOSED")).toBe("closed");
    expect(countError("NOTE_REQUIRED")).toBe("note");
    expect(countError("BAD_AWB")).toBe("awb");
    expect(countError(undefined)).toBe("failed");
  });
});
