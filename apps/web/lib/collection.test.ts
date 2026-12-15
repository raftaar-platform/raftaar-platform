import { describe, expect, it } from "vitest";
import { parseCollect, parseWaiting } from "./collection";

describe("collection helpers", () => {
  it("reads the waiting list", () => {
    expect(
      parseWaiting([
        {
          id: "p1",
          awb: "REPK0000000018",
          name: "Ahmed",
          cod_minor: 250000,
          has_email: true,
          code_sent_at: null,
          locked: false,
        },
      ]),
    ).toEqual([
      {
        id: "p1",
        awb: "REPK0000000018",
        name: "Ahmed",
        codMinor: 250000,
        hasEmail: true,
        codeSentAt: null,
        locked: false,
      },
    ]);
    expect(parseWaiting(null)).toEqual([]);
  });
  it("reads results", () => {
    expect(parseCollect("ok")).toBe("ok");
    expect(parseCollect("wrong_code")).toBe("wrong_code");
    expect(parseCollect("weird")).toBe("failed");
  });
});
