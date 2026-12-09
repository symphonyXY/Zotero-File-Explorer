import { it, expect } from "vitest";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { project } from "../../src/main/library-index";
import { Store } from "../../src/main/store";
import { verifyFileBatch } from "../../src/main/file-batch";
import { identity } from "../../src/shared/models";
import { fileRef } from "../../src/shared/file-batch";
import { seed } from "./fixtures";

it("checks the captured attachment, reports every omission and deduplicates the delivered path", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "zfe-batch-test-"));
  try {
    const { original, translation } = await seed(dir, 3);
    const store = new Store(dir);
    await store.load();
    const papers = await project(store);
    const [first, second, third] = papers;
    const refs = [
      fileRef(first),
      fileRef({ ...first, attachment: first.primary }),
      fileRef(second),
      fileRef(third),
    ];
    const index = new Map(papers.map((p) => [identity(p), p]));
    const absent = second.attachments[0];
    absent.path = path.join(dir, "missing.pdf");
    absent.filename = "missing.pdf";
    third.attachments[0].path = "";
    first.primary = "TRANS001";
    const verify = () => verifyFileBatch(refs, index, () => true);
    const mixed = await verify();
    expect(mixed.paths).toEqual([await fs.realpath(original)]);
    expect(mixed.issues.map((i) => i.reason)).toEqual([
      "duplicate",
      "missing",
      "not_downloaded",
    ]);
    expect(mixed.issues[1]).toMatchObject({
      ref: refs[2],
      title: second.title,
      filename: "missing.pdf",
    });
    absent.path = translation;
    expect((await verify()).paths).toEqual([
      await fs.realpath(original),
      await fs.realpath(translation),
    ]);
    let checks = 0;
    await expect(
      verifyFileBatch(refs, index, () => ++checks === 1),
    ).rejects.toThrow("selection_changed");
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});
