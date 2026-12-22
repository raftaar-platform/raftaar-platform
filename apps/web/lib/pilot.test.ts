import { describe, expect, it } from "vitest";
import {
  PILOT_NEXT_STEP,
  PILOT_STAGE_LABEL,
  PILOT_STAGES,
  pilotInviteText,
  whatsappLink,
} from "./pilot";

describe("pilot", () => {
  it("labels and next steps cover every stage", () => {
    for (const s of PILOT_STAGES) {
      expect(PILOT_STAGE_LABEL[s]).toBeTruthy();
      expect(PILOT_NEXT_STEP[s]).toBeTruthy();
    }
  });
  it("builds a wa.me link for a PK mobile", () => {
    expect(whatsappLink("03001234567", "hi")).toBe("https://wa.me/923001234567?text=hi");
    expect(whatsappLink(null, "a b")).toBe("https://wa.me/?text=a%20b");
  });
  it("invite text carries the email and seller link", () => {
    const t = pilotInviteText("Test Shop", "shop@example.test");
    expect(t).toContain("shop@example.test");
    expect(t).toContain("https://raftaarexpress.pk/seller");
  });
});
