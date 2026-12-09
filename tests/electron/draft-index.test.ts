import { expect, it } from "vitest";
import http from "node:http";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { AddressInfo } from "node:net";
import { identity, type Draft, type Settings } from "../../src/shared/models";
import { Store } from "../../src/main/store";
import { seed } from "./fixtures";
import { startWorker } from "./worker-client";

it.each(["synthetic-instance", "replacement-instance"])(
  "keeps local edits to an open paper after sync removes it (server %s)",
  async (afterSync) => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "zfe-draft-index-"));
    const target = {
      instance: "synthetic-instance",
      library: "user:0",
      key: "P0000000",
    };
    let serverId = target.instance;
    const methods: string[] = [];
    const server = http.createServer((req, res) => {
      methods.push(req.method!);
      const url = new URL(req.url!, "http://127.0.0.1");
      res.setHeader("Zotero-Server-ID", serverId);
      res.setHeader("Last-Modified-Version", "11");
      if (url.pathname === "/api/users/0/items/" + target.key)
        res.end(
          JSON.stringify({
            data: { key: target.key, itemType: "journalArticle" },
          }),
        );
      else if (
        url.pathname === "/api/" ||
        url.searchParams.get("format") === "versions"
      )
        res.end("{}");
      else res.end("[]");
    });
    let worker: Awaited<ReturnType<typeof startWorker>> | undefined;
    try {
      await new Promise<void>((resolve) =>
        server.listen(0, "127.0.0.1", resolve),
      );
      const { port } = server.address() as AddressInfo;
      await seed(dir, 2, `http://127.0.0.1:${port}/api/`);
      worker = await startWorker(dir);
      const { call } = worker;
      const { settings } = await call<{ settings: Settings }>("boot");
      await call("settings", {
        ...settings,
        dataDirectory: dir,
        attachmentBase: dir,
      });
      const session = await call<{ draft: Draft }>("card-open", { target });
      const draft = { ...session.draft, text: "保留此版本\n包括空行\n\n" };
      serverId = afterSync;
      const meta = await call<{ count: number; instance: string }>("sync");
      expect(meta).toMatchObject({ count: 0, instance: afterSync });
      await call("draft", { target, draft });
      await call("flush");
      const reopened = new Store(dir);
      await reopened.load();
      expect(reopened.drafts[identity(target)]).toEqual(draft);
      await expect(call("card-save", { target, draft })).rejects.toThrow(
        "selection_changed",
      );
      await expect(
        call("draft", { target: { ...target, key: "P0000001" }, draft }),
      ).rejects.toThrow("selection_changed");
      await call("card-close", { target });
      await expect(call("draft", { target, draft })).rejects.toThrow(
        "selection_changed",
      );
      expect(new Set(methods)).toEqual(new Set(["GET"]));
    } finally {
      await worker?.terminate();
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
      await fs.rm(dir, { recursive: true, force: true });
    }
  },
);
