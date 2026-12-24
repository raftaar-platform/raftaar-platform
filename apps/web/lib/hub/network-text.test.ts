import { describe, expect, it } from "vitest";
import { NETWORK_MSG, NODE_TYPE_LABEL } from "./network-text";

describe("network admin text", () => {
  it("has a message for every database code", () => {
    for (const c of [
      "NODE_CODE",
      "PARENT_CITY",
      "NODE_HOLDS_CASH",
      "CORRIDOR_ENDPOINT",
      "ok",
      "failed",
    ]) {
      expect(NETWORK_MSG[c]).toBeTruthy();
    }
    expect(Object.keys(NODE_TYPE_LABEL)).toHaveLength(5);
  });
});
