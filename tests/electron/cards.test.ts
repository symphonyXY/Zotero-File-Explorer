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
