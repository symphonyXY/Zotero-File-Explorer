import { afterEach, describe, it, expect } from "vitest";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import { pathToFileURL } from "node:url";
import { LocalApi } from "../../src/main/local-api";
import {
  fallbackPath,
  validPaths,
  localFilePath,
  readBounded,
} from "../../src/main/paths";
import { Store } from "../../src/main/store";
import { project } from "../../src/main/library-index";
import { parseRecord, identity } from "../../src/shared/models";
import { synchronize } from "../../src/main/sync";
const dirs: string[] = [],
  servers: http.Server[] = [];
async function tmp() {
  const d = await fs.mkdtemp(path.join(os.tmpdir(), "zfe-unit-"));
  dirs.push(d);
  return d;
}
async function server(handler: http.RequestListener) {
  const s = http.createServer(handler);
  servers.push(s);
  await new Promise<void>((r) => s.listen(0, "127.0.0.1", r));
  return `http://127.0.0.1:${(s.address() as any).port}/api/`;
}
afterEach(async () => {
  for (const s of servers.splice(0)) {
    s.closeAllConnections();
    await new Promise<void>((r) => s.close(() => r()));
  }
  for (const d of dirs.splice(0))
    await fs.rm(d, { recursive: true, force: true });
});
describe("本地路径与原件保护", () => {
  it("中文空格 # % 可从 file URL 无损还原", async () => {
    const d = await tmp(),
      filename = path.join(d, "中文 空格 # %.pdf");
    await fs.writeFile(filename, "paper");
    expect(localFilePath(pathToFileURL(filename).href)).toBe(filename);
  });
  it.each([
    "https://example.com/x",
    "file:///C:/file.pdf?x=1",
    "file:///C:/file.pdf#part",
  ])("拒绝非纯文件 URL %s", (u) => expect(() => localFilePath(u)).toThrow());
  it("去重、过滤缺失和目录，不改变源文件", async () => {
    const d = await tmp(),
      f = path.join(d, "one.pdf");
    await fs.writeFile(f, "original");
    expect(await validPaths([f, f, path.join(d, "missing"), d])).toEqual([
      await fs.realpath(f),
    ]);
    expect(await fs.readFile(f, "utf8")).toBe("original");
  });
  it("storage 元数据不能路径穿越", async () => {
    const r = parseRecord({
      key: "FILE0001",
      itemType: "attachment",
      path: "storage:../outside.pdf",
    });
    expect(await fallbackPath(r, "C:\\Zotero", "")).toBe("");
  });
  it("相对附件不能逃逸基础目录", async () => {
    const d = await tmp(),
      r = parseRecord({
        key: "FILE0001",
        itemType: "attachment",
        path: "attachments:../outside.pdf",
      });
    expect(await fallbackPath(r, "", d)).toBe("");
  });
  it("256 KiB 安全上限", async () => {
    const d = await tmp(),
      f = path.join(d, "card.md");
    await fs.writeFile(f, Buffer.alloc(262145));
    await expect(readBounded(f, 262144)).rejects.toThrow("preview_too_large");
  });
});
describe("HTTP 与同步围栏", () => {
  it("分页与请求头正确，不使用系统代理", async () => {
    let requests = 0;
    const url = await server((req, res) => {
      expect(req.headers["zotero-api-version"]).toBe("3");
      res.setHeader("Zotero-Server-ID", "server-one");
      res.setHeader("Last-Modified-Version", "10");
      if (req.url === "/api/") {
        res.end("{}");
        return;
      }
      requests++;
      const start = Number(new URL(req.url!, url).searchParams.get("start"));
      res.end(
        JSON.stringify(
          Array.from({ length: start === 0 ? 100 : 1 }, (_, i) => ({
            i: start + i,
          })),
        ),
      );
    });
    const api = new LocalApi(url);
    await api.probe();
    const list = await api.listAll("users/0/items");
    expect(list.items).toHaveLength(101);
    expect(requests).toBe(2);
  });
  it("拒绝重定向", async () => {
    const url = await server((_req, res) => {
      res.writeHead(302, { Location: "http://example.com" });
      res.end();
    });
    await expect(new LocalApi(url).probe()).rejects.toThrow(
      "unexpected_redirect",
    );
  });
  it("实例变化立即停止", async () => {
    let i = 0;
    const url = await server((_req, res) => {
      res.setHeader("Zotero-Server-ID", ++i === 1 ? "one" : "two");
      res.end("[]");
    });
    const api = new LocalApi(url);
    await api.probe();
    await expect(api.get("users/0/items")).rejects.toThrow("instance_changed");
  });
  it("分页版本变化立即停止", async () => {
    let i = 0;
    const url = await server((_req, res) => {
      res.setHeader("Last-Modified-Version", String(++i));
      res.end(JSON.stringify(Array(100).fill({})));
    });
    await expect(new LocalApi(url).listAll("users/0/items")).rejects.toThrow(
      "library_changed_during_sync",
    );
  });
  it("失败同步不清空旧快照", async () => {
    const d = await tmp(),
      store = new Store(d);
    await store.load();
    store.snapshot.instance = "retained";
    const url = await server((_req, res) => {
      res.writeHead(403);
      res.end();
    });
    store.settings.apiUrl = url;
    await expect(
      synchronize(store.settings, store.snapshot, () => {}),
    ).rejects.toThrow("api_disabled");
    expect(store.snapshot.instance).toBe("retained");
  });
});
describe("独立索引与星标", () => {
  it("结构损坏的合法 JSON 也保留并恢复默认", async () => {
    const d = await tmp();
    await fs.writeFile(
      path.join(d, "drafts.json"),
      JSON.stringify({ one: { text: 123 } }),
    );
    await fs.writeFile(
      path.join(d, "overrides.json"),
      JSON.stringify({ wrong: { path: 5 } }),
    );
    const s = new Store(d);
    await s.load();
    expect(s.drafts).toEqual({});
    expect(s.overrides).toEqual({});
    expect(
      (await fs.readdir(d)).filter((n) => n.includes(".invalid-")),
    ).toHaveLength(2);
  });
  it("并发保存不同文献草稿不会互相覆盖", async () => {
    const d = await tmp(),
      s = new Store(d);
    await s.load();
    const draft = {
      attachment: "CARD0001",
      baseMd5: "",
      text: "one",
      creating: false,
      confirmedKeys: [],
    };
    await Promise.all([
      s.setDraft("one", draft),
      s.setDraft("two", { ...draft, text: "two" }),
    ]);
    const again = new Store(d);
    await again.load();
    expect(again.drafts.one.text).toBe("one");
    expect(again.drafts.two.text).toBe("two");
  });
  it("保存完成不能清除较新的本地草稿", async () => {
    const d = await tmp(),
      s = new Store(d);
    await s.load();
    const draft = {
      attachment: "CARD0001",
      baseMd5: "",
      text: "newer",
      creating: false,
      confirmedKeys: [],
    };
    await s.setDraft("one", draft);
    await s.setDraft("one", null, "older");
    expect(s.drafts.one.text).toBe("newer");
    await s.setDraft("one", null, "newer");
    expect(s.drafts.one).toBeUndefined();
  });
  it("重建投影保留覆盖和星标，跨库同 Key 不混淆", async () => {
    const d = await tmp(),
      f = path.join(d, "paper.dual.pdf");
    await fs.writeFile(f, "synthetic");
    const store = new Store(path.join(d, "app"));
    await store.load();
    store.snapshot = {
      instance: "one",
      lastSync: "",
      libraries: [
        { id: "user:0", name: "personal", prefix: "users/0", version: 1 },
        { id: "group:2", name: "Group", prefix: "groups/2", version: 1 },
      ],
      collections: [],
      records: {},
    };
    for (const l of store.snapshot.libraries)
      store.snapshot.records[l.id] = [
        parseRecord({
          key: "PAPER001",
          itemType: "journalArticle",
          title: "A paper",
        }),
        parseRecord({
          key: "FILE0001",
          itemType: "attachment",
          parentItem: "PAPER001",
          filename: path.basename(f),
          path: f,
          linkMode: "imported_file",
        }),
      ];
    const ident = { instance: "one", library: "user:0", key: "PAPER001" };
    store.stars.add(identity(ident));
    store.overrides[identity({ ...ident, key: "FILE0001" })] = {
      state: "original",
    };
    const papers = await project(store);
    expect(papers.find((p) => p.library === "user:0")?.primary).toBe(
      "FILE0001",
    );
    expect(papers.find((p) => p.library === "user:0")?.starred).toBe(true);
    expect(papers.find((p) => p.library === "group:2")?.starred).toBe(false);
    expect(store.overrides[identity({ ...ident, key: "FILE0001" })]).toEqual({
      state: "original",
    });
  });
  it("损坏设置留存后恢复默认", async () => {
    const d = await tmp();
    await fs.writeFile(path.join(d, "settings.json"), "{broken");
    const s = new Store(d);
    await s.load();
    expect(s.warning).toBe("index_recovered");
    expect(
      (await fs.readdir(d)).some((n) => n.startsWith("settings.json.invalid-")),
    ).toBe(true);
  });
});
