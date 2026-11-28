import { afterEach, describe, it, expect } from "vitest";
import fs from "node:fs/promises";
import path from "node:path";
// @ts-expect-error Independent Node maintenance utility intentionally has no renderer types.
import { cleanup } from "../../scripts/safe-clean.mjs";
const base = path.resolve("out/qa"),
  dirs: string[] = [];
async function tmp() {
  await fs.mkdir(base, { recursive: true });
  const d = await fs.mkdtemp(path.join(base, "cleanup-test-"));
  dirs.push(d);
  return d;
}
afterEach(async () => {
  for (const d of dirs.splice(0)) {
    if (path.dirname(d) !== base) throw Error("Unsafe test fixture cleanup");
    await fs.rm(d, { recursive: true, force: true });
  }
});
describe("清理边界", () => {
  it("拒绝项目根和项目外目标", async () => {
    await expect(cleanup(["."], "synthetic boundary test")).rejects.toThrow(
      "outside project",
    );
    await expect(
      cleanup(["../outside"], "synthetic boundary test"),
    ).rejects.toThrow("outside project");
  });
  it("预览不删除，应用仅删除列出的文件并先保存清单", async () => {
    const d = await tmp(),
      known = path.join(d, "known"),
      unknown = path.join(d, "unknown");
    await fs.writeFile(known, "generated");
    await fs.writeFile(unknown, "user");
    const preview = await cleanup([known], "synthetic cleanup regression");
    expect(preview.entries).toHaveLength(1);
    expect(await fs.readFile(known, "utf8")).toBe("generated");
    const result = await cleanup([known], "synthetic cleanup regression", {
      apply: true,
    });
    expect(
      JSON.parse(await fs.readFile(result.manifest, "utf8")).entries[0].sha256,
    ).toMatch(/^[a-f0-9]{64}$/);
    expect(await fs.readFile(unknown, "utf8")).toBe("user");
    await expect(fs.access(known)).rejects.toThrow();
  });
  it("拒绝目录 junction，不进入目标", async () => {
    const d = await tmp(),
      target = path.join(d, "target"),
      link = path.join(d, "link");
    await fs.mkdir(target);
    await fs.writeFile(path.join(target, "keep"), "original");
    await fs.symlink(
      target,
      link,
      process.platform === "win32" ? "junction" : "dir",
    );
    await expect(
      cleanup([link], "synthetic junction regression", { apply: true }),
    ).rejects.toThrow("Reparse point");
    expect(await fs.readFile(path.join(target, "keep"), "utf8")).toBe(
      "original",
    );
  });
  it("默认拒绝硬链接，内容保持不变", async () => {
    const d = await tmp(),
      f = path.join(d, "original"),
      alias = path.join(d, "alias");
    await fs.writeFile(f, "original");
    await fs.link(f, alias);
    await expect(
      cleanup([alias], "synthetic hardlink regression", { apply: true }),
    ).rejects.toThrow("Hard-linked");
    expect(await fs.readFile(f, "utf8")).toBe("original");
  });
});
