import { describe, expect, it } from "vitest";
import { identity, type Paper } from "../../src/shared/models";
import { SearchPages } from "../../src/main/search-pages";

function makePaper(i: number): Paper {
  const key =
    "P" +
    Math.floor(i / 2)
      .toString()
      .padStart(7, "0");
  return {
    key,
    instance: "synthetic-pages",
    library: i % 2 ? "user:0" : "group:12",
    title: i < 400 ? "Same title" : "Title " + Math.floor(i / 2),
    authors: "",
    year: "",
    doi: "",
    tags: [],
    collections: [],
    attachments: [],
    cards: [],
    primary: "F" + key.slice(1),
    status: "available",
    cardState: "card_none",
    starred: false,
    search: "",
    filename: "paper.pdf",
    size: 1,
    type: ".pdf",
  };
}

describe("cached worker search order", () => {
  it.each([false, true])(
    "delivers every paper across equal titles, descending=%s",
    (descending) => {
      const pages = new SearchPages();
      const papers = Array.from({ length: 20001 }, (_, i) =>
        makePaper(20000 - i),
      );
      const first = pages.page("main", papers, { descending, limit: 20000 });
      expect(first.total).toBe(20001);
      expect(first.rows).toHaveLength(200);
      const quick = pages.page("quick", papers, { limit: 20000 });
      expect(quick.rows).toHaveLength(100);
      expect(quick.total).toBe(20001);
      const found = [...first.rows];
      for (let offset = 200; offset < first.total; offset += 200) {
        const page = pages.page("main", papers, { token: first.token, offset });
        found.push(...page.rows);
        if (offset === 20000) expect(page.rows).toHaveLength(1);
      }
      expect(new Set(found.map(identity)).size).toBe(20001);
      const ties = found.filter((p) => p.title === "Same title");
      expect(ties.map((p) => [p.library, p.key])).toEqual(
        Array.from({ length: 400 }, (_, i) => [
          i < 200 ? "group:12" : "user:0",
          "P" + String(i % 200).padStart(7, "0"),
        ]),
      );
      const tail = pages.selection("main", {
        token: first.token,
        offset: 19999,
        limit: 2000,
      });
      expect(tail.rows.map(identity)).toEqual(found.slice(19999).map(identity));
      expect(Object.keys(tail.rows[0]).sort()).toEqual([
        "instance",
        "key",
        "library",
        "primary",
        "status",
      ]);
      expect(found.at(-1)?.title).toBe(
        descending ? "Same title" : "Title 10000",
      );
    },
  );

  it("rejects stale window tokens after filter, sort or index replacement", () => {
    const pages = new SearchPages();
    const papers = [makePaper(0)];
    const original = pages.page("main", papers, {});
    expect(() => pages.selection("quick", original)).toThrow(
      "selection_changed",
    );
    const next = pages.page("main", papers, {
      text: "no match",
      descending: true,
    });
    expect(() =>
      pages.page("main", papers, { token: original.token, offset: 200 }),
    ).toThrow("selection_changed");
    expect(next.total).toBe(0);
    pages.invalidate();
    expect(() => pages.selection("main", next)).toThrow("selection_changed");
    expect(() => pages.page("main", papers, { offset: -1 })).toThrow(
      "invalid_selection",
    );
  });
});
