import { describe, it, expect } from "vitest";
import {
  classify,
  globMatch,
  validateRules,
} from "../../src/shared/classification";
import {
  parseRecord,
  identity,
  emptySearch,
  type Paper,
  type Rule,
} from "../../src/shared/models";
import { normalize, tokens, searchPapers } from "../../src/shared/search";
import { isCard, hasMarker, cardTemplate } from "../../src/shared/cards";
import { validateApiUrl, validateApiPath } from "../../src/main/local-api";
const record = (filename: string, title = "") =>
  parseRecord({
    key: "ABCD1234",
    itemType: "attachment",
    filename,
    title,
    linkMode: "imported_file",
    parentItem: "PAPER001",
  });
describe("保守附件分类", () => {
  it.each([
    "paper.dual.pdf",
    "paper.LR_dual.pdf",
    "paper.TB_dual.pdf",
    "paper.mono.pdf",
    "paper.dual-cut.pdf",
    "paper.crop-compare.pdf",
    "paper.single-compare.pdf",
    "paper.compare.pdf",
  ])("识别 %s", (name) => expect(classify(record(name))[0]).toBe("translated"));
  it.each(["paper-dual.pdf", "paper.cut.pdf", "paper-cut.pdf"])(
    "保留歧义 %s",
    (name) => expect(classify(record(name))[0]).toBe("review"),
  );
  it("旧后缀需要同名原件佐证", () =>
    expect(
      classify(record("paper-dual.pdf"), [
        { ...record("paper.pdf"), key: "SIBLING1" },
      ])[0],
    ).toBe("translated"));
  it("哈希前缀可与同级原件核对", () =>
    expect(
      classify(record("a123456789-paper-dual.pdf"), [
        { ...record("paper.pdf"), key: "SIBLING1" },
      ])[0],
    ).toBe("translated"));
  it("不能把普通 dual 标题判为译件", () =>
    expect(classify(record("dual approach.pdf", "Dual networks"))[0]).toBe(
      "original",
    ));
  it("仅标题证据进入待确认", () =>
    expect(classify(record("paper.pdf", "babeldoc"))[0]).toBe("review"));
  it("手动分类先于自定义与内置规则", () => {
    const rule: Rule = {
      name: "x",
      pattern: "*.pdf",
      state: "review",
      target: "filename",
      enabled: true,
    };
    expect(classify(record("paper.dual.pdf"), [], [rule], "original")).toEqual([
      "original",
      "manual",
    ]);
  });
  it("规则按顺序且忽略大小写", () => {
    const rules: Rule[] = [
      {
        name: "first",
        pattern: "*.PDF",
        state: "original",
        target: "filename",
        enabled: true,
      },
      {
        name: "second",
        pattern: "*",
        state: "translated",
        target: "filename",
        enabled: true,
      },
    ];
    expect(classify(record("paper.dual.pdf"), [], rules)).toEqual([
      "original",
      "rule:first",
    ]);
  });
  it("不允许以手动覆盖开放任意文件类型", () =>
    expect(classify(record("evil.exe"), [], [], "original")[0]).toBe(
      "excluded",
    ));
  it("不开放纯网址附件", () =>
    expect(
      classify({ ...record("paper.pdf"), linkMode: "linked_url" })[0],
    ).toBe("excluded"));
  it("通配符不会执行正则", () => {
    expect(globMatch("a1.pdf", "a[1].?df")).toBe(true);
    expect(globMatch("anything", "*".repeat(250) + "b")).toBe(false);
  });
  it("保留 fnmatch 字符范围及否定规则", () => {
    expect(globMatch("paper-3.PDF", "paper-[1-5].pdf")).toBe(true);
    expect(globMatch("paper-a.pdf", "paper-[!0-9].pdf")).toBe(true);
    expect(globMatch("paper-3.pdf", "paper-[!0-9].pdf")).toBe(false);
  });
  it("拒绝非法规则", () =>
    expect(() =>
      validateRules([
        {
          name: "",
          pattern: "",
          state: "original",
          target: "filename",
          enabled: true,
        },
      ]),
    ).toThrow());
});
const p = (
  title: string,
  tags: string[] = [],
  collections: string[] = [],
): Paper => ({
  instance: "one",
  library: "user:0",
  key: title,
  title,
  authors: "José",
  year: "2025",
  doi: "",
  tags,
  collections,
  attachments: [],
  cards: [],
  primary: "FILE0001",
  status: "available",
  cardState: "card_none",
  starred: false,
  search: normalize(title + " José"),
  filename: "paper.pdf",
  size: 1,
  type: ".pdf",
});
describe("归一化和查询", () => {
  it("去重音、大小写和大小写折叠", () =>
    expect(normalize("ÉTUDES Straße")).toBe("etudes strasse"));
  it("引号内多词是同一短语", () =>
    expect(tokens('"Deep learning" José')).toEqual(["deep learning", "jose"]));
  it("不完整引号使用保守分词", () =>
    expect(tokens('"Deep learning')).toEqual(['"deep', "learning"]));
  it("多词使用 AND", () =>
    expect(
      searchPapers([p("deep learning"), p("deep ocean")], {
        ...emptySearch,
        text: "deep jose learning",
      }).total,
    ).toBe(1));
  it("短语不是分离关键词", () =>
    expect(
      searchPapers([p("deep ocean learning")], {
        ...emptySearch,
        text: '"deep learning"',
      }).total,
    ).toBe(0));
  it("标签和分类精确命中", () => {
    const papers = [p("A", ["cat"], ["ONE"]), p("B", ["category"], ["ONEX"])];
    expect(
      searchPapers(papers, { ...emptySearch, tag: "cat", collection: "ONE" })
        .total,
    ).toBe(1);
  });
  it("星标与实例库身份独立", () => {
    expect(identity(p("SAMEKEY1"))).not.toBe(
      identity({ ...p("SAMEKEY1"), library: "group:1" }),
    );
    expect(
      searchPapers([p("A"), { ...p("B"), starred: true }], {
        ...emptySearch,
        starred: true,
      }).total,
    ).toBe(1);
  });
});
describe("卡片标记", () => {
  it("中英模板均有安全标记", () => {
    expect(hasMarker(cardTemplate())).toBe(true);
    expect(hasMarker("\uFEFF" + cardTemplate(true))).toBe(true);
  });
  it("不把普通 Markdown 当速览卡", () =>
    expect(isCard(record("notes.md"))).toBe(false));
  it("标签仅在合法子附件上有效", () => {
    const r = { ...record("PaperCard.md"), tags: ["zfe-paper-card"] };
    expect(isCard(r)).toBe(true);
    expect(isCard({ ...r, parent: "" })).toBe(false);
    expect(isCard({ ...r, linkMode: "linked_file" })).toBe(false);
  });
  it("版本和类型都必须出现在 frontmatter", () => {
    expect(hasMarker("card_type: explorer-paper-card\nschema_version: 1")).toBe(
      false,
    );
    expect(
      hasMarker("---\ncard_type: explorer-paper-card\n---\nschema_version: 1"),
    ).toBe(false);
  });
});
describe("回环 API 安全", () => {
  it.each([
    "http://127.0.0.1:23119/api/",
    "http://localhost:23119/api",
    "http://[::1]:23119/api/",
  ])("规范化 %s", (u) =>
    expect(validateApiUrl(u)).toBe("http://127.0.0.1:23119/api/"),
  );
  it.each([
    "https://127.0.0.1/api/",
    "http://example.com/api/",
    "http://127.0.0.1.evil/api/",
    "http://user:pass@localhost/api/",
    "http://localhost/api/?x=1",
    "http://localhost/api/#x",
    "file:///api/",
    "http://localhost/other",
  ])("拒绝 %s", (u) => expect(() => validateApiUrl(u)).toThrow());
  it.each([
    "/users",
    "../users",
    "users/../x",
    "http://evil",
    "users/%2e%2e",
    "users?x=y",
    "users\\..\\x",
  ])("拒绝路径 %s", (p) => expect(() => validateApiPath(p)).toThrow());
});
