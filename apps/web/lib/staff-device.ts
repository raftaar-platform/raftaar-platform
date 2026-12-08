/**
 * Staff device binding (T-053). The browser keeps a random device key in an httpOnly cookie;
 * the database stores only a keyed hash and decides: 'ok', 'revoked' or 'limit'.
 */
export const DEVICE_COOKIE = "rx_dev";
export const DEVICE_KEY_RE = /^[A-Za-z0-9_-]{43}$/;
export const DEVICE_COOKIE_MAX_AGE = 60 * 60 * 24 * 400; // ~13 months

export type DeviceStatus = "ok" | "revoked" | "limit";

export const isDeviceKey = (v: unknown): v is string =>
  typeof v === "string" && DEVICE_KEY_RE.test(v);

export function parseDeviceStatus(v: unknown): DeviceStatus | null {
  return v === "ok" || v === "revoked" || v === "limit" ? v : null;
}

/** 32 random bytes as base64url without padding = 43 characters. */
export function newDeviceKey(bytes: Uint8Array): string {
  if (bytes.length !== 32) throw new Error("need 32 bytes");
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Short, human label from the user agent, e.g. "Chrome on Android". No version numbers kept. */
export function deviceLabel(ua: string | null | undefined): string {
  const s = ua ?? "";
  const os = /Android/i.test(s)
    ? "Android"
    : /iPhone|iPad|iOS/i.test(s)
      ? "iPhone/iPad"
      : /Windows/i.test(s)
        ? "Windows"
        : /Mac OS X|Macintosh/i.test(s)
          ? "Mac"
          : /Linux/i.test(s)
            ? "Linux"
            : "Unknown system";
  const br = /Edg\//.test(s)
    ? "Edge"
    : /OPR\//.test(s)
      ? "Opera"
      : /SamsungBrowser/.test(s)
        ? "Samsung Internet"
        : /Chrome\//.test(s)
          ? "Chrome"
          : /Firefox\//.test(s)
            ? "Firefox"
            : /Safari\//.test(s)
              ? "Safari"
              : "Browser";
  return `${br} on ${os}`;
}

/** Staff pages a device check may return to (same list as the 2FA return address, plus hub and rider). */
export function safeDeviceNext(v: unknown): string {
  const s = typeof v === "string" ? v : "";
  return /^\/(admin|finance|hub|rider|counter|cash)(\/[a-z0-9-]*)*$/.test(s) ? s : "/admin";
}
