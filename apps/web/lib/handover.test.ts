import { describe, expect, it } from "vitest";
import {
  conductorPhone,
  isHandoverToken,
  parseConfirm,
  parsePartnerView,
  shareText,
} from "./handover";

describe("handover link helpers", () => {
  it("checks tokens", () => {
    expect(isHandoverToken("abcDEF123-_abcDEF123-_abcd")).toBe(true);
    expect(isHandoverToken("short")).toBe(false);
    expect(isHandoverToken("bad token with spaces 1234567")).toBe(false);
  });
  it("parses confirm results", () => {
    expect(parseConfirm("ok")).toBe("ok");
    expect(parseConfirm("weird")).toBe("not_found");
  });
  it("parses the partner view", () => {
    const v = parsePartnerView({
      manifest: "MF-ISB-261215-0001",
      from: "ISB-HUB-01",
      to: "MUX-HUB-01",
      vehicle: "LES 1234",
      status: "LOCKED",
      expired: false,
      locked_out: false,
      confirmed_at: null,
      conductor: null,
      crates: [{ code: "CR-ISB-000001", seal: "SEAL-1001" }],
    });
    expect(v?.crates).toEqual([{ code: "CR-ISB-000001", seal: "SEAL-1001" }]);
    expect(parsePartnerView(null)).toBeNull();
  });
  it("never puts a code in the WhatsApp text", () => {
    const t = shareText("https://raftaarexpress.pk/m/TOKEN", "MF-1");
    expect(t).toContain("https://raftaarexpress.pk/m/TOKEN");
    expect(t).not.toMatch(/\b\d{6}\b/);
  });
  it("cleans conductor phones", () => {
    expect(conductorPhone("")).toBeNull();
    expect(conductorPhone("0300 1234567")).toBe("+923001234567");
    expect(conductorPhone("123")).toBe(false);
  });
});
