import { describe, expect, it } from "vitest";
import { HUB_PHOTO_TEXT, hubPhotoError } from "./hub-photos";

describe("hubPhotoError", () => {
  it("maps database errors to messages", () => {
    expect(hubPhotoError("TOO_MANY_PHOTOS")).toBe("too_many");
    expect(hubPhotoError("NOT_STAFF_AT_THIS_NODE")).toBe("not_staff");
    expect(hubPhotoError("PHOTO_MISSING")).toBe("photo");
    expect(hubPhotoError("boom")).toBe("failed");
    expect(hubPhotoError(undefined)).toBe("failed");
  });
  it("has the same messages in Urdu and English", () => {
    expect(Object.keys(HUB_PHOTO_TEXT.ur.errors).sort()).toEqual(
      Object.keys(HUB_PHOTO_TEXT.en.errors).sort(),
    );
  });
});
