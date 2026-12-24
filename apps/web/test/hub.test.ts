import { describe, expect, it } from "vitest";
import { parseBoard, parseScanResults, scannedAwbs } from "../lib/hub/hub";

describe("hub scanning", () => {
  it("splits scanner input, drops repeats and flags junk", () => {
    const r = scannedAwbs("REPK0000000018\nrepk0000000018\n\nREPK0000000026, hello");
    expect(r.valid).toEqual(["REPK0000000018", "REPK0000000026"]);
    expect(r.invalid).toEqual(["HELLO"]);
  });

  it("reads results and the board defensively", () => {
    expect(
      parseScanResults([{ awb: "A", ok: true, to: "IN_HUB", local: false }, { nope: 1 }]),
    ).toEqual([{ awb: "A", ok: true, to: "IN_HUB", local: false }]);
    const b = parseBoard({
      node: { id: "n", code: "ISB-HUB-01", city: "Islamabad" },
      ready: [{ awb: "A", cod_minor: "100" }],
      riders: [{ id: "r", name: "Rider", out_now: 2 }],
    });
    expect(b.ready[0]?.codMinor).toBe(100);
    expect(b.riders[0]?.outNow).toBe(2);
    expect(parseBoard(null).node).toBeNull();
  });
});
