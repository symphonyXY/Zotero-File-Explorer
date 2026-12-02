import { expect, it } from "vitest";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { startWorker } from "./worker-client";
import { seed } from "./fixtures";
import { fileRef, type FileRef } from "../../src/shared/file-batch";
import type { VerifiedBatch } from "../../src/main/file-batch";

it("verifies all 20,001 selected papers through the production worker", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "zfe-20001-"));
  let worker: Awaited<ReturnType<typeof startWorker>> | undefined;
  try {
    const { original, snapshot } = await seed(dir, 20001);
    const last = path.join(dir, "末篇 original.pdf");
    await fs.writeFile(last, "%PDF-1.4\nLast fixture\n");
    const attachment = snapshot.records["user:0"].find(
      (a) => a.key === "F0020000",
    )!;
    attachment.path = last;
    await fs.writeFile(path.join(dir, "index.json"), JSON.stringify(snapshot));
    worker = await startWorker(dir);
    const { call } = worker;
    const query = await call<{ token: number; total: number }>("search", {
      scope: "main",
      request: {},
    });
    const refs: FileRef[] = [];
    for (let offset = 0; offset < query.total; offset += 2000) {
      const page = await call<{ rows: (FileRef & { primary: string })[] }>(
        "search-selection",
        {
          scope: "main",
          request: { token: query.token, offset, limit: 2000 },
        },
      );
      refs.push(...page.rows.map(fileRef));
    }
    expect(refs).toHaveLength(20001);
    const batch = await call<VerifiedBatch>("files", refs);
    expect(new Set(batch.paths)).toEqual(
      new Set([await fs.realpath(original), await fs.realpath(last)]),
    );
    expect(batch.issues).toHaveLength(19999);
    expect(batch.issues.every((i) => i.reason === "duplicate")).toBe(true);
  } finally {
    await worker?.terminate();
    await fs.rm(dir, { recursive: true, force: true });
  }
}, 30000);
