import { describe, expect, it } from "vitest";
// @ts-expect-error -- a plain script without types
import { previousTag, problems, releaseBody, render } from "../scripts/changelog.mjs";

const notes = {
  added: [{ uk: "Застосунок оновлюється сам.", en: "The app updates\n  itself." }],
  improved: [],
  fixed: [{ uk: "Панель прокручується.", en: "The panel scrolls." }],
};

describe("changelog script", () => {
  it("finds the previous release by version number", () => {
    const tags = ["v0.10.0", "v0.9.0", "v0.6.3", "v1.0.0-beta", ""];
    expect(previousTag("0.10.0", tags)).toBe("v0.9.0");
    expect(previousTag("0.10.1", tags)).toBe("v0.10.0");
    expect(previousTag("0.6.3", tags)).toBeNull();
  });

  it("writes the same items in Ukrainian, then in English, without empty sections", () => {
    expect(render(notes)).toBe(
      "# Українська\n\n## ✨ Нові функції\n\n- Застосунок оновлюється сам.\n\n## 🐛 Виправлення\n\n- Панель прокручується.\n\n# English\n\n## ✨ New features\n\n- The app updates itself.\n\n## 🐛 Fixes\n\n- The panel scrolls.\n",
    );
  });

  it("says so in both languages when nothing is noticeable", () => {
    const text = render({ added: [], improved: [], fixed: [] });
    expect(text).toContain("помітних змін у застосунку немає");
    expect(text).toContain("A technical release");
  });

  it("rejects a missing language, Russian letters and pull request numbers", () => {
    expect(problems(notes)).toEqual([]);
    expect(problems({ added: [{ uk: "Новый экран.", en: "" }], improved: [], fixed: [{ uk: "Так.", en: "Fixed in #12." }] })).toHaveLength(3);
    expect(problems({ added: [], improved: [] })).toHaveLength(1);
  });

  it("puts the install steps under the notes, with the first-launch hint only when not notarized", () => {
    const body = releaseBody("0.6.4", render(notes), true);
    expect(body.indexOf("# English")).toBeLessThan(body.indexOf("Consilium 0.6.4 для macOS"));
    expect(body).not.toContain("right-click");
    expect(releaseBody("0.6.4", "", false)).toContain("right-click");
  });
});
