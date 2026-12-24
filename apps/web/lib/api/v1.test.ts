import { describe, expect, it } from "vitest";
import { apiError, bearer, errorCode } from "./v1";

describe("booking API helpers", () => {
  it("reads the bearer key", () => {
    const r = new Request("https://x.test", { headers: { Authorization: "Bearer rx_live_abc" } });
    expect(bearer(r)).toBe("rx_live_abc");
    expect(bearer(new Request("https://x.test"))).toBe("");
  });
  it("maps database errors to HTTP", async () => {
    expect(errorCode("COD_OVER_LIMIT:500000")).toBe("COD_OVER_LIMIT");
    expect(apiError("API_KEY_INVALID").status).toBe(401);
    expect(apiError("RATE_LIMITED").headers.get("Retry-After")).toBe("60");
    expect(apiError("NOT_FOUND").status).toBe(404);
    expect(apiError("UNKNOWN_CITY").status).toBe(422);
    expect(apiError("something odd").status).toBe(500);
    expect(await apiError("UNKNOWN_CITY").json()).toEqual({ error: { code: "UNKNOWN_CITY" } });
  });
});
