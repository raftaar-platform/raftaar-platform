import { describe, expect, it } from "vitest";
import { careerErrorFrom, lines, paragraphs, parseNews, parseOpenings } from "./careers";

describe("careers and newsroom", () => {
  it("parses openings and keeps only known apply paths", () => {
    const o = parseOpenings([
      {
        id: "1",
        slug: "rider",
        work_type: "job_or_freelance",
        title_en: "Rider",
        title_ur: "رائیڈر",
        apply_path: "/apply/rider",
        eligibility_en: ["CNIC", 3],
      },
      { id: "2", slug: "x", work_type: "weird", title_en: "X", apply_path: "https://evil.test" },
      { slug: "no-id", title_en: "Y" },
      null,
    ]);
    expect(o).toHaveLength(2);
    expect(o[0]?.applyPath).toBe("/apply/rider");
    expect(o[0]?.eligibility.en).toEqual(["CNIC"]);
    expect(o[1]?.applyPath).toBeNull();
    expect(o[1]?.workType).toBe("job");
  });
  it("parses news and splits text safely", () => {
    expect(
      parseNews([{ slug: "a", title_en: "A", published_at: "2026-12-08T00:00:00Z" }])[0]
        ?.publishedAt,
    ).toBe("2026-12-08T00:00:00Z");
    expect(paragraphs("One\n\nTwo\n  \nThree")).toEqual(["One", "Two", "Three"]);
    expect(lines(" a \n\n b \n")).toEqual(["a", "b"]);
  });
  it("maps database errors", () => {
    expect(careerErrorFrom("CV_REQUIRED")).toBe("cv");
    expect(careerErrorFrom("NOT_OPEN")).toBe("closed");
    expect(careerErrorFrom("boom")).toBe("failed");
  });
});
