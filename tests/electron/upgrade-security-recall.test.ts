import { afterEach, describe, it, expect } from "vitest";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import {
  isUncOrDevicePath,
  localFilePath,
  fallbackPath,
  fileStatus,
  validPaths,
  readBounded,
} from "../../src/main/paths";
import { verifyFileBatch } from "../../src/main/file-batch";
import { Store } from "../../src/main/store";
import { LocalApi, validateApiUrl } from "../../src/main/local-api";
import { CardTransfer } from "../../src/main/card-transfer";
import { PaperCards } from "../../src/main/paper-cards";
import { hasLibraryChanges, synchronize } from "../../src/main/sync";
import { project, applyLocalCardToPaper } from "../../src/main/library-index";
import {
  columnMinWidth,
  defaults,
  emptySearch,
  identity,
  parseRecord,
  stripHtmlToText,
  type Snapshot,
  type LocalCard,
  type Paper,
} from "../../src/shared/models";
import {
  validateRules,
  sortAttachments,
} from "../../src/shared/classification";
import {
  moveCardBlock,
  reorderCardBlocks,
} from "../../src/renderer/features/card-blocks";
import {
  applyCardMeta,
  buildAiRecallPrompt,
  builtinCardTemplates,
  extractCardMeta,
  extractTemplateStructure,
  formatZoteroCluesSection,
  hasCardContent,
  hasMarker,
  parseAiRecallPaste,
  parseCardBlocks,
  prepareNewCardText,
} from "../../src/shared/cards";
import { orderedPapers, wirePaper, paperHasCard } from "../../src/shared/search";
import { fileRef } from "../../src/shared/file-batch";

const dirs: string[] = [];
const servers: http.Server[] = [];

async function tmp() {
  const d = await fs.mkdtemp(path.join(os.tmpdir(), "zfe-upgrade-"));
  dirs.push(d);
  return d;
}

async function server(handler: http.RequestListener) {
  const s = http.createServer(handler);
  servers.push(s);
  await new Promise<void>((r) => s.listen(0, "127.0.0.1", r));
  return `http://127.0.0.1:${(s.address() as any).port}/api/`;
}

function makePaper(overrides: Partial<Paper> = {}): Paper {
  return {
    instance: "srv",
    library: "user:0",
    key: "PAPER001",
    title: "Security Paper",
    authors: "Alice",
    year: "2026",
    doi: "",
    tags: [],
    collections: [],
    attachments: [],
    cards: [],
    primary: "",
    status: "available",
    cardState: "card_none",
    starred: false,
    search: "",
    filename: "paper.pdf",
    size: 100,
    type: ".pdf",
    ...overrides,
  };
}

afterEach(async () => {
  for (const s of servers.splice(0)) {
    s.closeAllConnections();
    await new Promise<void>((r) => s.close(() => r()));
  }
  for (const d of dirs.splice(0))
    await fs.rm(d, { recursive: true, force: true });
});

describe("安全加固与边界校验", () => {
  it("阻断 UNC 与 Windows 设备路径，避免 NTLM 凭证泄露", async () => {
    expect(isUncOrDevicePath("\\\\attacker\\share\\paper.pdf")).toBe(true);
    expect(isUncOrDevicePath("//attacker/share/paper.pdf")).toBe(true);
    expect(isUncOrDevicePath("\\\\?\\C:\\paper.pdf")).toBe(true);
    expect(isUncOrDevicePath("\\\\.\\pipe\\zotero")).toBe(true);
    expect(isUncOrDevicePath("C:\\Library\\paper.pdf")).toBe(false);

    expect(() => localFilePath("file://attacker/share/paper.pdf")).toThrow(
      "invalid_file_url",
    );
    expect(await fileStatus("\\\\attacker\\share\\paper.pdf")).toMatchObject({
      status: "not_downloaded",
      size: 0,
    });
    expect(await validPaths(["\\\\attacker\\share\\paper.pdf"])).toEqual([]);
    await expect(
      readBounded("\\\\attacker\\share\\paper.pdf", 4096),
    ).rejects.toThrow("invalid_file_url");

    const rec = parseRecord({
      key: "ATT00001",
      itemType: "attachment",
      path: "\\\\attacker\\share\\paper.pdf",
    });
    expect(await fallbackPath(rec, "", "")).toBe("");
  });

  it("fallbackPath 仅拦截真正逃逸目录，不误伤 ..notes.pdf 文件名", async () => {
    const base = await tmp();
    const validDoubleDot = path.join(base, "..notes.pdf");
    await fs.writeFile(validDoubleDot, "ok");

    const safeRec = parseRecord({
      key: "ATT00002",
      itemType: "attachment",
      path: "attachments:..notes.pdf",
    });
    expect(await fallbackPath(safeRec, "", base)).toBe(validDoubleDot);

    const escapeRec = parseRecord({
      key: "ATT00003",
      itemType: "attachment",
      path: "attachments:../outside.pdf",
    });
    expect(await fallbackPath(escapeRec, "", base)).toBe("");
  });

  it("validPaths(requireSupported) 与 verifyFileBatch 拒绝可执行文件及指向 .exe 的符号链接", async () => {
    const dir = await tmp();
    const exe = path.join(dir, "payload.exe");
    const pdf = path.join(dir, "paper.pdf");
    await fs.writeFile(exe, "MZ");
    await fs.writeFile(pdf, "%PDF");

    expect(await validPaths([exe, pdf], { requireSupported: true })).toEqual([
      await fs.realpath(pdf),
    ]);

    const paper = makePaper({
      primary: "ATT00010",
      attachments: [
        {
          instance: "srv",
          library: "user:0",
          key: "ATT00010",
          parent: "PAPER001",
          filename: "evil.pdf",
          title: "evil.pdf",
          path: exe,
          state: "original",
          reason: "default",
          status: "available",
          size: 2,
        },
      ],
    });
    const index = new Map<string, Paper>([[identity(paper), paper]]);
    const res = await verifyFileBatch([fileRef(paper)], index, () => true);
    expect(res.paths).toEqual([]);
    expect(res.issues[0]?.reason).toBe("permission");

    // 若本机权限允许创建符号链接，同时验证 .pdf 软链指向 .exe 会在 realpath 后被拦截
    const link = path.join(dir, "disguised.pdf");
    let linked = false;
    try {
      await fs.symlink(exe, link, "file");
      linked = true;
    } catch {
      linked = false;
    }
    if (linked) {
      expect(await validPaths([link], { requireSupported: true })).toEqual([]);
      paper.attachments[0].path = link;
      const linkRes = await verifyFileBatch([fileRef(paper)], index, () => true);
      expect(linkRes.paths).toEqual([]);
      expect(linkRes.issues[0]?.reason).toBe("permission");
    }
  });

  it("validateSettings 白名单过滤未知键、校验新选项并规范化 apiUrl", async () => {
    const dir = await tmp();
    const store = new Store(dir);
    await store.load();
    await store.setSettings({
      ...defaults,
      palette: "teal",
      viewMode: "table",
      inspectorWidth: 420,
      apiUrl: "http://127.0.0.1:23119/api",
      windowBounds: { width: 1400, height: 900, x: 50, y: 40 },
      extraInjectedKey: "bad",
    } as any);

    const store2 = new Store(dir);
    await store2.loadSettingsOnly();
    const loaded = store2.settings;
    expect(loaded.palette).toBe("teal");
    expect(loaded.viewMode).toBe("table");
    expect(loaded.inspectorWidth).toBe(420);
    expect(loaded.apiUrl).toBe("http://127.0.0.1:23119/api/");
    expect(loaded.windowBounds).toEqual({
      width: 1400,
      height: 900,
      x: 50,
      y: 40,
    });
    expect("extraInjectedKey" in (loaded as any)).toBe(false);

    expect(() => validateApiUrl("https://evil.example.com/api/")).toThrow(
      "invalid_api_url",
    );
    expect(validateApiUrl("http://127.0.0.1:80/api/")).toBe(
      "http://127.0.0.1:80/api/",
    );
  });

  it("validateRules 限制规则名称长度 <= 120", () => {
    expect(() =>
      validateRules([
        {
          name: "a".repeat(121),
          pattern: "译",
          state: "translated",
          target: "filename",
          enabled: true,
        },
      ]),
    ).toThrow("invalid_settings");
  });
});

describe("同步增量预检、断线保护与 Zotero 10 授权作用域", () => {
  it("LocalApi.probe 兼容真实 Zotero 的纯文本 /api/ 响应，同时拒绝无 Zotero 头的 HTML 网页", async () => {
    const zoteroUrl = await server((_req, res) => {
      res.setHeader("Content-Type", "text/plain");
      res.setHeader("Zotero-API-Version", "3");
      res.setHeader("X-Zotero-Version", "10.0.10");
      res.setHeader("Zotero-Server-ID", "DNdWuFeFgeZx");
      res.end("Nothing to see here.");
    });
    const api = new LocalApi(zoteroUrl);
    expect(await api.probe()).toBe("DNdWuFeFgeZx");
    api.close();

    const htmlUrl = await server((_req, res) => {
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      res.end("<!doctype html><html><body>Not Zotero</body></html>");
    });
    const badApi = new LocalApi(htmlUrl);
    await expect(badApi.probe()).rejects.toThrow("unsupported_api");
    badApi.close();
  });

  it("hasLibraryChanges 在库版本未变更时返回 false，变更时返回 true", async () => {
    let version = 10;
    const url = await server((req, res) => {
      res.setHeader("Zotero-Server-ID", "srv-check");
      res.setHeader("Last-Modified-Version", String(version));
      if (req.url === "/api/") {
        res.end("{}");
        return;
      }
      if (req.url?.startsWith("/api/users/0/groups")) {
        res.end("[]");
        return;
      }
      if (req.url?.startsWith("/api/users/0/items?format=versions")) {
        res.end(JSON.stringify({ PAPER001: version }));
        return;
      }
      res.statusCode = 404;
      res.end();
    });

    const snap: Snapshot = {
      instance: "srv-check",
      lastSync: "2026-12-08T00:00:00Z",
      libraries: [
        { id: "user:0", name: "personal", prefix: "users/0", version: 10 },
      ],
      collections: [],
      records: {
        "user:0": [
          parseRecord({ key: "PAPER001", itemType: "journalArticle", title: "A" }),
        ],
      },
    };
    const settings = { ...defaults, apiUrl: url };

    expect(await hasLibraryChanges(settings, snap)).toBe(false);
    version = 11;
    expect(await hasLibraryChanges(settings, snap)).toBe(true);
  });

  it("同步中途 /file 断线时不得吞掉 offline 错误", async () => {
    let fileCalls = 0;
    const url = await server((req, res) => {
      res.setHeader("Zotero-Server-ID", "srv-drop");
      res.setHeader("Last-Modified-Version", "5");
      if (req.url === "/api/") {
        res.end("{}");
        return;
      }
      if (req.url?.startsWith("/api/users/0/groups")) {
        res.end("[]");
        return;
      }
      if (req.url?.startsWith("/api/users/0/collections")) {
        res.end("[]");
        return;
      }
      if (req.url?.startsWith("/api/users/0/items?format=versions")) {
        res.end(JSON.stringify({ PAPER001: 5, ATT00001: 5 }));
        return;
      }
      if (req.url?.startsWith("/api/users/0/items?")) {
        res.end(
          JSON.stringify([
            {
              key: "PAPER001",
              version: 5,
              data: { key: "PAPER001", itemType: "journalArticle", title: "P" },
            },
            {
              key: "ATT00001",
              version: 5,
              data: {
                key: "ATT00001",
                itemType: "attachment",
                parentItem: "PAPER001",
                filename: "p.pdf",
              },
            },
          ]),
        );
        return;
      }
      if (req.url?.includes("/file")) {
        fileCalls++;
        req.socket.destroy();
        return;
      }
      res.statusCode = 404;
      res.end();
    });

    const emptySnap: Snapshot = {
      instance: "",
      lastSync: "",
      libraries: [],
      collections: [],
      records: {},
    };
    await expect(
      synchronize({ ...defaults, apiUrl: url }, emptySnap, () => {}),
    ).rejects.toThrow("offline");
    expect(fileCalls).toBe(1);
  });

  it("CardTransfer 在 remember=false 时同一次保存仅授权 1 次并在结束后清空，revoke 立即撤销", async () => {
    let authCalls = 0;
    let postCalls = 0;
    const url = await server((req, res) => {
      res.setHeader("Zotero-Server-ID", "srv-auth");
      if (req.url === "/api/") {
        res.end("{}");
        return;
      }
      if (req.url === "/api/local/authorize") {
        authCalls++;
        res.end(JSON.stringify({ key: "temp-secret", remember: false }));
        return;
      }
      postCalls++;
      expect(req.headers["zotero-api-key"]).toBe("temp-secret");
      res.end("ok");
    });

    const api = new LocalApi(url);
    await api.probe();
    const transfer = new CardTransfer(api);
    expect(transfer.hasKey()).toBe(false);

    await transfer.withSaveScope(async () => {
      await transfer.post("users/0/items", Buffer.from("[]"), "application/json");
      expect(transfer.hasKey()).toBe(true);
      await transfer.post("users/0/items", Buffer.from("[]"), "application/json");
    });
    expect(authCalls).toBe(1);
    expect(postCalls).toBe(2);
    expect(transfer.hasKey()).toBe(false);

    transfer.key = "persistent-key";
    transfer.remember = true;
    expect(transfer.hasKey()).toBe(true);
    transfer.revoke();
    expect(transfer.hasKey()).toBe(false);
    expect(transfer.remember).toBe(false);
  });
});

describe("速览记忆卡、Zotero 线索提取、离线 AI 助手与全文检索", () => {
  it("extractCardMeta / applyCardMeta 兼容元信息往返、旧卡回退与正文中独立 --- 线", () => {
    const v2 = applyCardMeta("# 解决什么问题\n\n内容\n\n---\n\n后半段\n", {
      tldr: "一句话核心结论",
      readingStatus: "deep",
      importance: 4,
      keywords: ["对比学习", "检索增强"],
    });
    expect(hasMarker(v2)).toBe(true);
    const meta = extractCardMeta(v2);
    expect(meta).toEqual({
      tldr: "一句话核心结论",
      readingStatus: "deep",
      importance: 4,
      keywords: ["对比学习", "检索增强"],
    });
    expect(v2).toContain("---\n\n后半段");

    // 无 YAML 键值对的独立 --- 不得被误当作 frontmatter 剥离
    const plain = "---\n纯文字水平线\n---\n\n后半段";
    expect(parseCardBlocks(plain).frontmatter).toBe("");
    expect(hasMarker(plain)).toBe(false);

    // v1 旧卡可自动提取首句作为回退 TL;DR
    const v1 =
      "---\ncard_type: explorer-paper-card\nschema_version: 1\n---\n\n# 解决什么问题\n\n本文提出一种零开销索引方法。\n";
    expect(hasMarker(v1)).toBe(true);
    expect(extractCardMeta(v1).tldr).toBe("本文提出一种零开销索引方法。");
  });

  it("离线 AI 提示词生成与粘贴解析、Zotero 线索排版与模板结构提取", () => {
    const samplePaper = makePaper({
      title: "FlashAttention",
      authors: "Tri Dao",
      year: "2022",
      venue: "NeurIPS",
      abstract: "IO-aware exact attention algorithm.",
      clues: [
        {
          key: "ANN1",
          kind: "annotation",
          text: "Tiling avoids HBM reads",
          comment: "核心加速点",
          page: "4",
        },
        {
          key: "N1",
          kind: "note",
          text: "作者开源了 CUDA 实现",
        },
      ],
    });

    const prompt = buildAiRecallPrompt(samplePaper);
    expect(prompt).toContain("FlashAttention");
    expect(prompt).toContain("Tiling avoids HBM reads");

    const parsed = parseAiRecallPaste(
      "```markdown\n" +
        "---\n" +
        "card_type: explorer-paper-card\n" +
        "schema_version: 1\n" +
        'tldr: "利用片上 SRAM 分块避免注意力矩阵反复读写显存"\n' +
        "reading_status: deep\n" +
        "importance: 5\n" +
        'keywords: ["FlashAttention", "IO-aware", "显存优化"]\n' +
        "---\n\n" +
        "# 解决什么问题\n\n长序列自注意力受限于显存带宽。\n\n" +
        "# 核心做法与结论\n\n分块计算 Softmax 并在反向传播重算。\n\n" +
        "# 对我的启发与局限\n\n适合工程加速参考。\n" +
        "```",
    );
    expect(parsed.meta.tldr).toContain("SRAM 分块");
    expect(parsed.meta.keywords).toEqual([
      "FlashAttention",
      "IO-aware",
      "显存优化",
    ]);
    expect(parsed.meta.readingStatus).toBe("deep");
    expect(parsed.meta.importance).toBe(5);
    expect(parsed.text).toContain("# 解决什么问题");
    expect(hasMarker(parsed.text)).toBe(true);

    const cluesMd = formatZoteroCluesSection(samplePaper);
    expect(cluesMd).toContain("Zotero 摘要与高亮线索");
    expect(cluesMd).toContain("p.4");
    expect(cluesMd).toContain("作者开源了 CUDA 实现");

    const tpl = extractTemplateStructure(
      "# 解决什么问题\n\n具体细节\n\n# 核心做法与结论\n\n结果",
    );
    expect(tpl).toContain("# 解决什么问题");
    expect(tpl).toContain("# 核心做法与结论");
    expect(tpl).not.toContain("具体细节");
  });

  it("parseRecord 与 project 提取摘要/期刊/高亮线索，并融合本地速览卡进入全文检索", async () => {
    const dir = await tmp();
    const pdf = path.join(dir, "sample.pdf");
    await fs.writeFile(pdf, "%PDF-1.7");

    expect(stripHtmlToText("<p>Hello <b>World</b>&nbsp;&amp; Zotero</p>")).toBe(
      "Hello World & Zotero",
    );

    const store = new Store(dir);
    await store.load();
    const attRecord = parseRecord({
      key: "ATT00001",
      itemType: "attachment",
      parentItem: "PAPER001",
      filename: "sample.pdf",
      contentType: "application/pdf",
    });
    attRecord.path = pdf;

    store.snapshot = {
      instance: "srv-recall",
      lastSync: "2026-12-08T10:00:00Z",
      libraries: [
        { id: "user:0", name: "personal", prefix: "users/0", version: 1 },
      ],
      collections: [],
      records: {
        "user:0": [
          parseRecord({
            key: "PAPER001",
            itemType: "journalArticle",
            title: "Memory Recall Study",
            abstractNote: "Explores spaced repetition for researchers.",
            publicationTitle: "CHI 2026",
            date: "2026-05-01",
            dateAdded: "2026-05-02T00:00:00Z",
            dateModified: "2026-05-03T00:00:00Z",
            creators: [{ lastName: "Lin", firstName: "Wei" }],
          }),
          attRecord,
          parseRecord({
            key: "NOTE0001",
            itemType: "note",
            parentItem: "PAPER001",
            note: "<p>实验样本量 <b>120</b> 人</p>",
          }),
          parseRecord({
            key: "ANNO0001",
            itemType: "annotation",
            parentItem: "ATT00001",
            annotationText: "Retrieval cues double recall speed",
            annotationComment: "关键发现",
            annotationColor: "#ffd400",
            annotationPageLabel: "12",
          }),
        ],
      },
    };

    const card: LocalCard = {
      text: "# 解决什么问题\n\n看过的论文容易忘。",
      tldr: "三秒线索卡片显著提升论文复盘效率",
      readingStatus: "skimmed",
      importance: 4,
      keywords: ["复盘", "记忆线索"],
      updatedAt: "2026-12-08T11:00:00Z",
    };
    const pid = identity({
      instance: "srv-recall",
      library: "user:0",
      key: "PAPER001",
    });
    await store.save("index", store.snapshot);
    await store.setLocalCard(pid, card);
    await store.flushDrafts();

    // 重新加载 Store 验证 cards.json 持久化
    const store2 = new Store(dir);
    await store2.load();
    expect(store2.cards[pid]?.tldr).toBe(card.tldr);

    const papers = await project(store2);
    expect(papers).toHaveLength(1);
    const p = papers[0];
    expect(p.abstract).toContain("spaced repetition");
    expect(p.venue).toBe("CHI 2026");
    expect(p.clues).toHaveLength(2);
    expect((p.clues ?? []).map((c) => c.kind).sort()).toEqual([
      "annotation",
      "note",
    ]);
    expect(p.tldr).toBe("三秒线索卡片显著提升论文复盘效率");
    expect(p.readingStatus).toBe("skimmed");
    expect(p.importance).toBe(4);
    expect(p.hasLocalCard).toBe(true);
    expect(paperHasCard(p)).toBe(true);

    // 检索能命中本地速览卡 TL;DR、关键词、摘要和期刊
    expect(
      orderedPapers(papers, { ...emptySearch, text: "三秒线索" }),
    ).toHaveLength(1);
    expect(
      orderedPapers(papers, { ...emptySearch, text: "CHI 2026" }),
    ).toHaveLength(1);
    expect(
      orderedPapers(papers, { ...emptySearch, readingStatus: "skimmed" }),
    ).toHaveLength(1);
    expect(
      orderedPapers(papers, { ...emptySearch, readingStatus: "deep" }),
    ).toHaveLength(0);
    expect(
      orderedPapers(papers, { ...emptySearch, needsCard: true }),
    ).toHaveLength(0);

    // O(1) 原地更新速览卡后立即命中新关键词
    await store2.setLocalCard(pid, {
      ...card,
      tldr: "全新更新的结论",
      readingStatus: "deep",
      keywords: ["新标签"],
    });
    const updated = applyLocalCardToPaper(p, store2);
    expect(
      orderedPapers([updated], { ...emptySearch, text: "全新更新" }),
    ).toHaveLength(1);
    expect(
      orderedPapers([updated], { ...emptySearch, readingStatus: "deep" }),
    ).toHaveLength(1);

    // wirePaper 剥离 search 大字段，降低 IPC 载荷
    const wired = wirePaper(updated);
    expect(wired.search).toBe("");
    expect(wired.tldr).toBe("全新更新的结论");
  });

  it("紧凑表格列宽最小约束与旧版 5 列默认配置平滑迁移", async () => {
    expect(columnMinWidth("status", "zh_CN")).toBeGreaterThanOrEqual(92);
    expect(columnMinWidth("cardState", "zh_CN")).toBeGreaterThanOrEqual(118);
    expect(columnMinWidth("status", "en")).toBeGreaterThanOrEqual(132);
    expect(columnMinWidth("cardState", "en")).toBeGreaterThanOrEqual(144);
    expect(defaults.columns).toEqual(["title", "status", "cardState"]);

    // 未改动过列的旧版 5 列配置自动迁移至三列默认
    const dirLegacy = await tmp();
    const { columnsVersion: _unused, ...legacySettings } = defaults;
    await fs.writeFile(
      path.join(dirLegacy, "settings.json"),
      JSON.stringify({
        ...legacySettings,
        columns: ["title", "authors", "year", "status", "cardState"],
        columnWidths: { ...defaults.columnWidths, status: 110, cardState: 110 },
      }),
    );
    const storeLegacy = new Store(dirLegacy);
    await storeLegacy.loadSettingsOnly();
    expect(storeLegacy.settings.columns).toEqual([
      "title",
      "status",
      "cardState",
    ]);
    expect(storeLegacy.settings.columnWidths.status).toBe(96);
    expect(storeLegacy.settings.columnWidths.cardState).toBe(120);

    // 用户自定义列组合保持不变；旧版 memory 视图配置自动回落为 table
    const dirCustom = await tmp();
    await fs.writeFile(
      path.join(dirCustom, "settings.json"),
      JSON.stringify({
        ...legacySettings,
        viewMode: "memory",
        columns: ["title", "authors", "year", "cardState"],
      }),
    );
    const storeCustom = new Store(dirCustom);
    await storeCustom.loadSettingsOnly();
    expect(storeCustom.settings.viewMode).toBe("table");
    expect(storeCustom.settings.columns).toEqual([
      "title",
      "authors",
      "year",
      "cardState",
    ]);
  });

  it("PaperCards.trash 仅允许将已校验速览卡 MD 移入 Zotero 回收站并拦截原件 PDF", async () => {
    const writes: { method: string; url: string; body: string; version?: string }[] = [];
    const server = http.createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on("data", (c) => chunks.push(c));
      req.on("end", () => {
        const body = Buffer.concat(chunks).toString("utf8");
        res.setHeader("Zotero-API-Version", "3");
        res.setHeader("Zotero-Server-ID", "SERVER01");
        res.setHeader("Last-Modified-Version", "12");
        if (req.method === "POST" && req.url === "/api/local/authorize") {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ key: "TRASHKEY", remember: false }));
          return;
        }
        if (req.method === "GET" && req.url === "/api/users/0/items/PARENT01") {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(
            JSON.stringify({
              data: { key: "PARENT01", itemType: "journalArticle", version: 5 },
            }),
          );
          return;
        }
        if (
          req.method === "GET" &&
          req.url?.startsWith("/api/users/0/items/PARENT01/children")
        ) {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(
            JSON.stringify([
              {
                data: {
                  key: "CARD0001",
                  parentItem: "PARENT01",
                  itemType: "attachment",
                  linkMode: "imported_file",
                  filename: "PaperCard.md",
                  title: "Paper Card",
                  contentType: "text/markdown",
                  tags: [{ tag: "zfe-paper-card" }],
                  version: 9,
                },
              },
              {
                data: {
                  key: "PDF00001",
                  parentItem: "PARENT01",
                  itemType: "attachment",
                  linkMode: "imported_file",
                  filename: "original.pdf",
                  title: "Original PDF",
                  contentType: "application/pdf",
                  tags: [],
                  version: 4,
                },
              },
            ]),
          );
          return;
        }
        if (req.method === "GET" && req.url === "/api/users/0/items/CARD0001") {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(
            JSON.stringify({
              data: {
                key: "CARD0001",
                parentItem: "PARENT01",
                itemType: "attachment",
                version: 9,
              },
            }),
          );
          return;
        }
        if (req.method === "PATCH" && req.url === "/api/users/0/items/CARD0001") {
          writes.push({
            method: req.method,
            url: req.url,
            body,
            version: String(req.headers["if-unmodified-since-version"] ?? ""),
          });
          res.writeHead(204);
          res.end();
          return;
        }
        res.writeHead(404);
        res.end();
      });
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    try {
      const port = (server.address() as any).port;
      const api = new LocalApi(`http://127.0.0.1:${port}/api/`);
      api.serverId = "SERVER01";
      const svc = new PaperCards(api, () => {});
      const target = {
        instance: "SERVER01",
        library: "user:0",
        key: "PARENT01",
      };

      // 安全边界：尝试删除原件 PDF 附件必须被直接拦截，零写请求发出
      await expect(svc.trash(target, "PDF00001")).rejects.toThrow("card_changed");
      expect(writes).toHaveLength(0);

      // 合法速览卡 MD 附件通过 PATCH { deleted: 1 } + 版本围栏移入回收站，且一次性密钥用完即清
      const res = await svc.trash(target, "CARD0001");
      expect(res.key).toBe("CARD0001");
      expect(writes).toEqual([
        {
          method: "PATCH",
          url: "/api/users/0/items/CARD0001",
          body: JSON.stringify({ deleted: 1 }),
          version: "9",
        },
      ]);
      expect(svc.transfer.hasKey()).toBe(false);
      api.close();
    } finally {
      server.close();
    }
  });

  it("一句话总结全选清空不再回弹，且输入空格与旧版兜底均正常", () => {
    const legacyV1 =
      "---\ncard_type: explorer-paper-card\nschema_version: 1\n---\n\n# 解决什么问题\n\n正文第一行内容\n";
    // 未声明 tldr 时仍向下兼容旧版兜底提取
    expect(extractCardMeta(legacyV1).tldr).toBe("正文第一行内容");

    // 主动清空为 "" 后必须保持为空，不得被正文第一行覆盖回来
    const cleared = applyCardMeta(legacyV1, { tldr: "" });
    expect(cleared).toContain('tldr: ""');
    expect(extractCardMeta(cleared).tldr).toBe("");

    // 输入带末尾空格的英文或短语时不吞空格
    const spaced = applyCardMeta(cleared, { tldr: "Hello " });
    expect(extractCardMeta(spaced).tldr).toBe("Hello ");
    expect(hasMarker(cleared)).toBe(true);
  });

  it("sortAttachments 始终将原始附件置于所有翻译与待确认文件上方", () => {
    const base = {
      instance: "S1",
      library: "user:0",
      parent: "P1",
      path: "",
      reason: "",
      status: "available",
      size: 1024,
    };
    const mixed = [
      { ...base, key: "TR000001", filename: "paper.dual.pdf", title: "译文", state: "translated" as const },
      { ...base, key: "RV000001", filename: "paper-cut.pdf", title: "待确认", state: "review" as const },
      { ...base, key: "OR000002", filename: "appendix.docx", title: "补充文档", state: "original" as const },
      { ...base, key: "OR000001", filename: "main.pdf", title: "正文 PDF", state: "original" as const },
      { ...base, key: "OR000003", filename: "alt.pdf", title: "备选主原件", state: "original" as const },
    ];
    const sorted = sortAttachments(mixed, "OR000003");
    expect(sorted.map((a) => a.key)).toEqual([
      "OR000003", // 设为主附件的原始 PDF 最上方
      "OR000001", // 其他原始 PDF
      "OR000002", // 其他原始文档
      "RV000001", // 待确认附件
      "TR000001", // 翻译产物
    ]);
  });

  it("moveCardBlock 与 reorderCardBlocks 精确处理实时换序与原位无操作", () => {
    const list = ["A", "B", "C", "D"];
    expect(moveCardBlock(list, 0, 2)).toEqual(["B", "C", "A", "D"]);
    expect(moveCardBlock(list, 3, 0)).toEqual(["D", "A", "B", "C"]);
    expect(moveCardBlock(list, 1, 1)).toBe(list);
    expect(reorderCardBlocks(list, 0, 2)).toEqual(["B", "A", "C", "D"]);
    expect(reorderCardBlocks(list, 0, 4)).toEqual(["B", "C", "D", "A"]);
    expect(reorderCardBlocks(list, 3, 0)).toEqual(["D", "A", "B", "C"]);
    expect(reorderCardBlocks(list, 2, 1)).toEqual(["A", "C", "B", "D"]);
    // 落回原位返回同一数组引用
    expect(reorderCardBlocks(list, 1, 1)).toBe(list);
    expect(reorderCardBlocks(list, 1, 2)).toBe(list);
  });

  it("新建卡片在正文模块输入文字不会复制到一句话总结，且未编辑模板仍视为未改动", () => {
    const builtins = builtinCardTemplates(false);
    const fresh = prepareNewCardText(builtins[0].content);
    expect(hasMarker(fresh)).toBe(true);
    expect(extractCardMeta(fresh).tldr).toBe("");
    expect(hasCardContent(fresh, builtins)).toBe(false);

    // 模拟用户在第一个模块「解决什么问题」输入文字
    const typed = fresh.replace("# 解决什么问题\n\n", "# 解决什么问题\n\n用户在正文里写的笔记内容\n\n");
    expect(extractCardMeta(typed).tldr).toBe("");
    expect(hasCardContent(typed, builtins)).toBe(true);
  });

  it("CardTransfer 持久化记住授权、遇 401 自动失效并单次重授、撤销清空凭据", async () => {
    const persisted: (string | null)[] = [];
    let authCalls = 0;
    let validKey = "fresh-key";
    const server = http.createServer((req, res) => {
      req.resume();
      req.on("end", () => {
        res.setHeader("Zotero-API-Version", "3");
        res.setHeader("Zotero-Server-ID", "SERVER99");
        if (req.url === "/api/local/authorize") {
          authCalls++;
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ key: validKey, remember: true }));
          return;
        }
        if (req.headers["zotero-api-key"] !== validKey) {
          res.writeHead(401);
          res.end();
          return;
        }
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true }));
      });
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    try {
      const port = (server.address() as any).port;
      const api = new LocalApi(`http://127.0.0.1:${port}/api/`);
      api.serverId = "SERVER99";
      const transfer = new CardTransfer(api, () => {}, (k) => persisted.push(k));

      // 1) 注入有效缓存密钥：零授权弹窗直接成功
      transfer.seedRememberedKey("fresh-key");
      await transfer.post("users/0/items", Buffer.from("[]"), "application/json");
      expect(authCalls).toBe(0);

      // 2) 注入已失效旧密钥：收到 401 后清空旧凭据并自动重授 1 次持久化新密钥
      transfer.seedRememberedKey("stale-key");
      await transfer.post("users/0/items", Buffer.from("[]"), "application/json");
      expect(authCalls).toBe(1);
      expect(persisted).toEqual([null, "fresh-key"]);

      // 3) 主动撤销：清空内存并通知持久化层删除密文
      transfer.revoke();
      expect(transfer.hasKey()).toBe(false);
      expect(persisted.at(-1)).toBe(null);
      api.close();
    } finally {
      server.close();
    }
  });

  it("Windows 安装的应用名称不附带版本号且安装向导启用原生高分屏 DPI 感知", async () => {
    const pkg = JSON.parse(
      await fs.readFile(path.resolve("package.json"), "utf8"),
    );
    expect(pkg.build?.nsis?.uninstallDisplayName).toBe("${productName}");
    const nsh = await fs.readFile(
      path.resolve("assets/installer/wizard.nsh"),
      "utf8",
    );
    expect(nsh).toContain("ManifestDPIAware true");
    expect(nsh).toContain("ZfeResampleImage");
  });
});
