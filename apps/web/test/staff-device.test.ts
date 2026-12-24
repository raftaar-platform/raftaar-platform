import { describe, expect, it } from "vitest";
import { parseStaffList, staffErrorFrom, needs2fa } from "../lib/staff/staff-admin";
import {
  deviceLabel,
  isDeviceKey,
  newDeviceKey,
  parseDeviceStatus,
  safeDeviceNext,
} from "../lib/staff/staff-device";

describe("staff device binding", () => {
  it("makes 43-character url-safe keys", () => {
    const k = newDeviceKey(new Uint8Array(32).fill(255));
    expect(k).toHaveLength(43);
    expect(isDeviceKey(k)).toBe(true);
    expect(isDeviceKey("short")).toBe(false);
    expect(() => newDeviceKey(new Uint8Array(16))).toThrow();
  });

  it("labels devices without version numbers", () => {
    expect(
      deviceLabel("Mozilla/5.0 (Linux; Android 14) AppleWebKit Chrome/131.0 Mobile Safari/537.36"),
    ).toBe("Chrome on Android");
    expect(
      deviceLabel("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0) Version/18.0 Mobile Safari/604.1"),
    ).toBe("Safari on iPhone/iPad");
    expect(deviceLabel(null)).toBe("Browser on Unknown system");
  });

  it("returns only to staff pages and reads statuses strictly", () => {
    expect(safeDeviceNext("/rider")).toBe("/rider");
    expect(safeDeviceNext("/admin/staff")).toBe("/admin/staff");
    expect(safeDeviceNext("/cash")).toBe("/cash");
    expect(safeDeviceNext("https://evil.test")).toBe("/admin");
    expect(safeDeviceNext("//evil.test")).toBe("/admin");
    expect(parseDeviceStatus("limit")).toBe("limit");
    expect(parseDeviceStatus("yes")).toBeNull();
  });
});

describe("staff list", () => {
  it("reads the list defensively and flags missing 2FA", () => {
    const [m, ...rest] = parseStaffList([
      {
        id: "00000000-0000-4000-8000-000000000001",
        name: "Ahmed",
        has_2fa: false,
        roles: [{ id: "00000000-0000-4000-8000-000000000002", role: "finance" }],
        devices: [{ id: "bad" }],
        device_limit: 3,
      },
      { id: "nope" },
    ]);
    expect(rest).toHaveLength(0);
    expect(m?.devices).toHaveLength(0);
    expect(m && needs2fa(m)).toBe(true);
    expect(staffErrorFrom("LAST_SUPER_ADMIN")).toBe("last_super");
    expect(staffErrorFrom("x")).toBe("failed");
  });
});
