import { afterEach, describe, expect, it } from "vitest";
import fs from "node:fs/promises";
import path from "node:path";
// @ts-expect-error Build utility is intentionally outside the renderer TypeScript surface.
import * as checksums from "../../scripts/release-checksums.mjs";
// @ts-expect-error Independent Node maintenance utility has no renderer types.
import { cleanup } from "../../scripts/safe-clean.mjs";
const directories: string[] = [];
async function fixture() {
  const base = path.resolve("out/qa");
  await fs.mkdir(base, { recursive: true });
  const directory = await fs.mkdtemp(path.join(base, "checksum-test-"));
  directories.push(directory);
  await fs.writeFile(
    path.join(directory, "ZoteroFileExplorer-Setup.exe"),
    "abc",
  );
  return directory;
}
afterEach(async () => {
  await cleanup(directories.splice(0), "Verified synthetic checksum fixtures", {
    apply: true,
    label: "checksum-tests",
  });
});
describe("发布校验清单", () => {
  it("生成标准 SHA-256 向量的可分发文本并回读验证", async () => {
    const directory = await fixture();
    await checksums.writeReleaseChecksums(directory);
    expect(
      await fs.readFile(path.join(directory, "SHA256SUMS.txt"), "utf8"),
    ).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad  ZoteroFileExplorer-Setup.exe\n",
    );
    await expect(
      checksums.verifyReleaseChecksums(directory),
    ).resolves.toMatchObject({
      filename: "ZoteroFileExplorer-Setup.exe",
    });
  });
  it("拒绝与安装包字节不匹配的过期校验清单", async () => {
    const directory = await fixture();
    await checksums.writeReleaseChecksums(directory);
    await fs.appendFile(
      path.join(directory, "ZoteroFileExplorer-Setup.exe"),
      "tampered",
    );
    await expect(checksums.verifyReleaseChecksums(directory)).rejects.toThrow(
      "mismatch",
    );
  });
  it("拒绝清单中的额外文件或项目外路径", async () => {
    const directory = await fixture();
    await checksums.writeReleaseChecksums(directory);
    const file = path.join(directory, "SHA256SUMS.txt");
    await fs.writeFile(
      file,
      (await fs.readFile(file, "utf8")).replace(
        "ZoteroFileExplorer-Setup.exe",
        "../outside.exe",
      ),
    );
    await expect(checksums.verifyReleaseChecksums(directory)).rejects.toThrow(
      "filename",
    );
  });
});
