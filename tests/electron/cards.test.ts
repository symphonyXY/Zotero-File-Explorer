import { describe, it, expect, afterEach } from "vitest";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import { pathToFileURL } from "node:url";
import { LocalApi } from "../../src/main/local-api";
import { PaperCards, newDraft } from "../../src/main/paper-cards";
import { md5 } from "../../src/main/card-transfer";
import { cardTemplate } from "../../src/shared/cards";
let s: http.Server | undefined,
  directory = "";
afterEach(async () => {
  s?.closeAllConnections();
  if (s) await new Promise<void>((r) => s!.close(() => r()));
  s = undefined;
  if (directory) await fs.rm(directory, { recursive: true, force: true });
  directory = "";
});
async function harness(
  options: { deny?: boolean; malicious?: boolean; multiple?: boolean } = {},
) {
  directory = await fs.mkdtemp(path.join(os.tmpdir(), "zfe-cards-"));
  const file = path.join(directory, "PaperCard.md");
  let bytes = Buffer.from(cardTemplate()),
    version = 10,
    uploads = 0,
    authorizations = 0;
  await fs.writeFile(file, bytes);
  let records = [
    {
      data: {
        key: "CARD0001",
        itemType: "attachment",
        parentItem: "PAPER001",
        linkMode: "imported_file",
        filename: "PaperCard.md",
        version: 10,
        tags: [{ tag: "zfe-paper-card" }],
      },
    },
  ];
  if (options.multiple)
    records.push({ data: { ...records[0].data, key: "CARD0002" } });
  let base = "";
  s = http.createServer(async (req, res) => {
    const url = new URL(req.url!, base);
    res.setHeader("Zotero-Server-ID", "instance-one");
    res.setHeader("Last-Modified-Version", String(version));
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(Buffer.from(chunk));
    const body = Buffer.concat(chunks);
    if (req.method === "GET") {
      if (url.pathname === "/api/users/0/items/PAPER001")
        res.end(
          JSON.stringify({
            data: { key: "PAPER001", itemType: "journalArticle" },
          }),
        );
      else if (url.pathname.endsWith("/children"))
        res.end(JSON.stringify(records));
      else if (url.pathname.endsWith("/file/view/url"))
        res.end(pathToFileURL(file).href);
      else {
        res.writeHead(404);
        res.end();
      }
      return;
    }
    if (url.pathname === "/api/local/authorize") {
      authorizations++;
      if (options.deny) {
        res.writeHead(403);
        res.end();
      } else res.end(JSON.stringify({ key: "test-key", remember: true }));
      return;
    }
    if (url.pathname === "/api/local/uploads/UPLOAD1") {
      uploads++;
      bytes = body;
      res.writeHead(201);
      res.end();
      return;
    }
    if (req.headers["zotero-api-key"] !== "test-key") {
      res.writeHead(401);
      res.end();
      return;
    }
    if (url.pathname.endsWith("/file")) {
      const form = new URLSearchParams(body.toString());
      if (req.headers["if-match"] !== md5(await fs.readFile(file))) {
        res.writeHead(412);
        res.end();
        return;
      }
      if (form.get("upload")) {
        await fs.writeFile(file, bytes);
        version++;
        res.writeHead(204);
        res.end();
        return;
      }
      res.end(
        JSON.stringify({
          uploadKey: "UPLOAD1",
          url: options.malicious
            ? "https://example.com/upload"
            : base + "local/uploads/UPLOAD1",
          prefix: "",
          suffix: "",
          contentType: "application/octet-stream",
        }),
      );
      return;
    }
    res.writeHead(404);
    res.end();
  });
  await new Promise<void>((r) => s!.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(s.address() as any).port}/api/`;
  const api = new LocalApi(base);
  api.serverId = "instance-one";
  const svc = new PaperCards(api, () => {}),
    target = { instance: "instance-one", library: "user:0", key: "PAPER001" };
  return {
    svc,
    target,
    file,
    getUploads: () => uploads,
    getAuthorizations: () => authorizations,
  };
}
describe("速览卡授权和冲突", () => {
  it("通过本机授权上传并复读确认", async () => {
    const h = await harness(),
      draft = await h.svc.read(h.target, "CARD0001");
    draft.text += "\nSaved card";
    const saved = await h.svc.save(h.target, draft);
    expect(saved.text).toBe(draft.text);
    expect(h.getUploads()).toBe(1);
    expect(h.getAuthorizations()).toBe(1);
  });
  it("外部改动不能覆盖，草稿仍在调用方", async () => {
    const h = await harness(),
      draft = await h.svc.read(h.target, "CARD0001");
    await fs.writeFile(h.file, "external edit");
    draft.text += "\nMy draft";
    await expect(h.svc.save(h.target, draft)).rejects.toThrow("card_conflict");
    expect(await fs.readFile(h.file, "utf8")).toBe("external edit");
    expect(h.getUploads()).toBe(0);
  });
  it("授权拒绝不改变现有卡片", async () => {
    const h = await harness({ deny: true }),
      draft = await h.svc.read(h.target, "CARD0001");
    const old = draft.text;
    draft.text += "\nEdit";
    await expect(h.svc.save(h.target, draft)).rejects.toThrow("card_denied");
    expect(await fs.readFile(h.file, "utf8")).toBe(old);
  });
  it("拒绝上传到远程或重定向目标", async () => {
    const h = await harness({ malicious: true }),
      draft = await h.svc.read(h.target, "CARD0001");
    draft.text += "\nEdit";
    await expect(h.svc.save(h.target, draft)).rejects.toThrow(
      "unexpected_upload",
    );
    expect(h.getUploads()).toBe(0);
  });
  it("多卡必须确认完整候选集合", async () => {
    const h = await harness({ multiple: true }),
      draft = await h.svc.read(h.target, "CARD0001");
    draft.text += "\nEdit";
    await expect(h.svc.save(h.target, draft)).rejects.toThrow("card_multiple");
    draft.confirmedKeys = ["CARD0001", "CARD0002"];
    await expect(h.svc.save(h.target, draft)).resolves.toHaveProperty(
      "text",
      draft.text,
    );
  });
  it("群组和失效实例不开放写入", async () => {
    const h = await harness();
    await expect(
      h.svc.candidates({ ...h.target, library: "group:1" }),
    ).rejects.toThrow("card_personal");
    await expect(
      h.svc.candidates({ ...h.target, instance: "other" }),
    ).rejects.toThrow("card_version");
  });
  it("新建卡片 key 满足 Zotero 要求", () => {
    for (let i = 0; i < 100; i++)
      expect(newDraft("").attachment).toMatch(/^[A-Z0-9]{8}$/);
  });
});

// Domain templates and serialization never touch Zotero or the filesystem.
import {
  builtinCardTemplates,
  cardModules,
  hasMarker,
  parseCardBlocks,
  serializeCardBlocks,
  validateCardTemplates,
  resolveCardTemplate,
  normalizeCardTemplate,
  formatPaperMetadataBlock,
  CARD_FRONTMATTER,
  hasCardContent,
} from "../../src/shared/cards";
import { Store, validateSettings } from "../../src/main/store";
import { defaults, type Paper } from "../../src/shared/models";
describe("模板与分块 Markdown", () => {
  it("提供四套双语模板、十个常用模块，并保留旧接口", () => {
    for (const english of [false, true]) {
      const templates = builtinCardTemplates(english);
      expect(templates.map((t) => t.id)).toEqual([
        "quick",
        "deep",
        "survey",
        "blank",
      ]);
      for (const template of templates) {
        expect(hasMarker(template.content)).toBe(true);
        expect(parseCardBlocks(template.content).blocks.length).toBeGreaterThan(
          0,
        );
      }
      expect(parseCardBlocks(templates[0].content).blocks).toHaveLength(3);
      expect(parseCardBlocks(templates[1].content).blocks).toHaveLength(7);
      expect(parseCardBlocks(templates[2].content).blocks).toHaveLength(4);
      expect(cardModules(english)).toHaveLength(10);
      expect(hasMarker(cardTemplate(english))).toBe(true);
    }
    expect(builtinCardTemplates()[0].name).toBe("极简速记");
    expect(builtinCardTemplates(true)[0].name).toBe("Quick Summary");
  });
  it.each([
    "",
    "没有标题的正文\n\n保留空行。",
    "\n",
    CARD_FRONTMATTER,
    CARD_FRONTMATTER.trimEnd(),
    CARD_FRONTMATTER +
      "# 摘要\n\n内容\n\n## 二级细节\n\n- 清单\n\n# 方法\n\n末尾\n",
    "\uFEFF---\r\ncard_type: explorer-paper-card\r\nschema_version: 1\r\nextra: keep\r\n---\r\n\r\n前置导语\r\n\r\n# 概括 ###\r\n正文\r\n\r\n# 方法\r\n",
    "## 旧卡片\n正文\n### 细节\n保留\n\n## 结论\n结尾",
    "导语\n\n```md\n# 不是章节\n```\n\n# 真章节\n\n~~~\n## 也不是章节\n~~~\n",
    "# 无换行的标题",
    "# 一级\n\n## 二级\n\n# 另一个\n",
  ])("原样往返：%j", (markdown) => {
    const { frontmatter, blocks } = parseCardBlocks(markdown);
    expect(serializeCardBlocks(frontmatter, blocks)).toBe(markdown);
  });
  it("隐藏 frontmatter 并保留导语，一级标题优先，代码围栏不拆块", () => {
    const parsed = parseCardBlocks(
      CARD_FRONTMATTER + "导语\n\n# 章节\n\n## 细节\n\n```\n# 代码\n```\n",
    );
    expect(parsed.frontmatter).toBe(CARD_FRONTMATTER);
    expect(parsed.blocks.map((b) => b.level)).toEqual([0, 1]);
    expect(parsed.blocks[1].body).toContain("## 细节");
    parsed.blocks[1].title = "重命名";
    expect(serializeCardBlocks(parsed.frontmatter, parsed.blocks)).toContain(
      "# 重命名\n",
    );
    const emptyHeading = parseCardBlocks("# 标题");
    emptyHeading.blocks[0].body = "新正文";
    expect(serializeCardBlocks("", emptyHeading.blocks)).toBe("# 标题\n新正文");
  });
  it("校验名称、身份、重复、数量与 UTF-8 内容大小，失效默认安全回退", () => {
    const valid = {
      id: "custom-test",
      name: "我的模板",
      content: normalizeCardTemplate("# 自由正文\n"),
    };
    expect(() => validateCardTemplates([valid])).not.toThrow();
    for (const bad of [
      null,
      [valid, valid],
      [{ ...valid, name: "  " }],
      [{ ...valid, name: "x".repeat(61) }],
      [{ ...valid, id: "quick" }],
      [{ ...valid, content: "# 无标记" }],
      [{ ...valid, content: CARD_FRONTMATTER + "汉".repeat(90000) }],
      Array.from({ length: 31 }, (_, i) => ({ ...valid, id: `custom-${i}` })),
    ])
      expect(() => validateCardTemplates(bad)).toThrow(
        "invalid_card_templates",
      );
    expect(resolveCardTemplate(valid.id, [valid])).toBe(valid.content);
    expect(resolveCardTemplate("custom-deleted", [])).toBe(
      builtinCardTemplates()[0].content,
    );
    expect(hasCardContent(valid.content, [])).toBe(true);
    expect(
      hasCardContent(builtinCardTemplates()[0].content, builtinCardTemplates()),
    ).toBe(false);
  });
  it("生成转义后的文献信息，无 DOI 时省略", () => {
    const paper = {
      title: "Title *with*\nmarkup",
      authors: "A; B",
      year: "2026",
      doi: "10.1234/example",
    } as Paper;
    expect(formatPaperMetadataBlock(paper)).toContain(
      "Title \\*with\\* markup",
    );
    expect(formatPaperMetadataBlock(paper, true)).toContain("**Authors**");
    expect(formatPaperMetadataBlock({ ...paper, doi: "" })).not.toContain(
      "DOI",
    );
  });
  it("旧 settings 补全新字段，原文件不被判损坏；新值仍严格校验并原子持久化", async () => {
    directory = await fs.mkdtemp(path.join(os.tmpdir(), "zfe-cards-settings-"));
    const { defaultCardTemplate, customCardTemplates, ...legacy } = defaults;
    await fs.writeFile(
      path.join(directory, "settings.json"),
      JSON.stringify({ ...legacy, sidebarWidth: 230, theme: "dark" }),
    );
    const store = new Store(directory);
    await store.load();
    expect(store.warning).toBe("");
    expect(store.settings.defaultCardTemplate).toBe("quick");
    expect(store.settings.customCardTemplates).toEqual([]);
    expect(store.settings.theme).toBe("dark");
    expect(store.settings.sidebarWidth).toBe(230);
    expect(await fs.readdir(directory)).toEqual(["settings.json"]);
    expect(() =>
      validateSettings({ ...store.settings, defaultCardTemplate: "unknown" }),
    ).toThrow();
    expect(() =>
      validateSettings({ ...store.settings, customCardTemplates: null as any }),
    ).toThrow();
    expect(() =>
      validateSettings({ ...store.settings, sidebarWidth: 380 }),
    ).not.toThrow();
    expect(() =>
      validateSettings({ ...store.settings, sidebarWidth: 381 }),
    ).toThrow();
    const custom = {
      id: "custom-local",
      name: "Local",
      content: normalizeCardTemplate("# Note\n"),
    };
    await store.setSettings({
      ...store.settings,
      customCardTemplates: [custom],
      defaultCardTemplate: custom.id,
    });
    const reloaded = new Store(directory);
    await reloaded.load();
    expect(reloaded.settings.customCardTemplates).toEqual([custom]);
    expect(reloaded.settings.defaultCardTemplate).toBe(custom.id);
  });
  it("损坏的新字段保留原文件而非静默补全", async () => {
    directory = await fs.mkdtemp(path.join(os.tmpdir(), "zfe-cards-settings-"));
    await fs.writeFile(
      path.join(directory, "settings.json"),
      JSON.stringify({ ...defaults, customCardTemplates: "invalid" }),
    );
    const store = new Store(directory);
    await store.load();
    expect(store.warning).toBe("index_recovered");
    expect(
      (await fs.readdir(directory)).some((f) =>
        f.startsWith("settings.json.invalid-"),
      ),
    ).toBe(true);
  });
});
