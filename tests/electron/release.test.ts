import { afterEach, describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
// @ts-expect-error Build utilities run in Node outside the renderer TypeScript surface.
import * as checksums from "../../scripts/release-checksums.mjs";
// @ts-expect-error Standalone Node packaging script.
import { publishCandidate } from "../../scripts/package.mjs";
// @ts-expect-error Independent Node maintenance utility has no renderer types.
import { cleanup } from "../../scripts/safe-clean.mjs";
const version = "7.12.0";
const filename = "ZoteroFileExplorer-v7.12.0-Setup.exe";
const directories: string[] = [];
async function fixture() {
  const base = path.resolve("out/qa");
  await fs.mkdir(base, { recursive: true });
  const directory = await fs.mkdtemp(path.join(base, "checksum-test-"));
  directories.push(directory);
  const candidate = path.join(directory, "candidate");
  const release = path.join(directory, "release");
  await fs.mkdir(candidate);
  await fs.mkdir(release);
  await fs.writeFile(path.join(candidate, filename), "abc");
  await fs.writeFile(path.join(candidate, "RELEASE_NOTES.md"), "测试版本说明");
  return { candidate, release };
}
afterEach(async () => {
  await cleanup(directories.splice(0), "Verified synthetic checksum fixtures", {
    apply: true,
    label: "checksum-tests",
  });
});
describe("发布校验清单", () => {
  it("生成标准 SHA-256 向量的可分发文本并回读验证", async () => {
    const { candidate } = await fixture();
    await checksums.writeReleaseChecksums(candidate, version);
    expect(await fs.readFile(path.join(candidate, "SHA256.txt"), "utf8")).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad  " +
        filename +
        "\n",
    );
    await expect(
      checksums.verifyReleaseChecksums(candidate, version),
    ).resolves.toMatchObject({ filename });
  });
  it("拒绝与安装包字节不匹配的过期校验清单", async () => {
    const { candidate } = await fixture();
    await checksums.writeReleaseChecksums(candidate, version);
    await fs.appendFile(path.join(candidate, filename), "tampered");
    await expect(
      checksums.verifyReleaseChecksums(candidate, version),
    ).rejects.toThrow("mismatch");
  });
  it("拒绝清单中的其他版本、额外文件或项目外路径", async () => {
    const { candidate } = await fixture();
    await checksums.writeReleaseChecksums(candidate, version);
    const file = path.join(candidate, "SHA256.txt");
    const original = await fs.readFile(file, "utf8");
    for (const invalid of [
      original.replace(filename, "../outside.exe"),
      original + original,
      original.replace("v7.12.0", "v7.11.0"),
    ]) {
      await fs.writeFile(file, invalid);
      await expect(
        checksums.verifyReleaseChecksums(candidate, version),
      ).rejects.toThrow("filename");
    }
    expect(() => checksums.releaseNames("../7.12.0")).toThrow("version");
  });
  it("按版本整目录交付，保留相邻版本和旧格式文件", async () => {
    const { candidate, release } = await fixture();
    await fs.mkdir(path.join(release, "v0.0.1"));
    await fs.writeFile(
      path.join(release, "ZoteroFileExplorer-Setup.exe"),
      "old bytes",
    );
    await checksums.writeReleaseChecksums(candidate, version);
    const { published, destination } = await publishCandidate(
      candidate,
      release,
      version,
    );
    expect(published).toBe(true);
    expect(path.basename(destination)).toBe("v7.12.0");
    expect((await fs.readdir(destination)).sort()).toEqual(
      ["RELEASE_NOTES.md", "SHA256.txt", filename].sort(),
    );
    expect(
      await fs.readFile(
        path.join(release, "ZoteroFileExplorer-Setup.exe"),
        "utf8",
      ),
    ).toBe("old bytes");
    expect((await fs.stat(path.join(release, "v0.0.1"))).isDirectory()).toBe(
      true,
    );
  });
  it("重新打包保留已有同版交付及本轮候选", async () => {
    const { candidate, release } = await fixture();
    const existing = path.join(release, "v" + version);
    await fs.mkdir(existing);
    await fs.writeFile(path.join(existing, filename), "original delivery");
    await checksums.writeReleaseChecksums(candidate, version);
    await expect(
      publishCandidate(candidate, release, version),
    ).resolves.toMatchObject({
      published: false,
      destination: existing,
    });
    expect(await fs.readFile(path.join(existing, filename), "utf8")).toBe(
      "original delivery",
    );
    await expect(
      checksums.verifyReleaseChecksums(candidate, version),
    ).resolves.toMatchObject({ filename });
  });
  it("说明缺失或指纹无效时交付区保持原状", async () => {
    const { candidate, release } = await fixture();
    await checksums.writeReleaseChecksums(candidate, version);
    await fs.rename(
      path.join(candidate, "RELEASE_NOTES.md"),
      path.join(candidate, "unexpected.md"),
    );
    await expect(publishCandidate(candidate, release, version)).rejects.toThrow(
      "contents",
    );
    await fs.rename(
      path.join(candidate, "unexpected.md"),
      path.join(candidate, "RELEASE_NOTES.md"),
    );
    await fs.appendFile(path.join(candidate, filename), "tampered");
    await expect(publishCandidate(candidate, release, version)).rejects.toThrow(
      "mismatch",
    );
    expect(await fs.readdir(release)).toEqual([]);
  });
  it("冒烟输出只接受与封装程序匹配的本轮项目内目录", async () => {
    const { candidate } = await fixture();
    const outside = path.join(
      os.tmpdir(),
      path.basename(path.dirname(candidate)),
      "qa",
    );
    const packagedQa = path.resolve("out/package-ABC123/work/qa");
    for (const [qa, message] of [
      [outside, "Expected the current NSIS session's QA directory"],
      [packagedQa, "QA directory must belong to the tested executable"],
    ]) {
      const result = spawnSync(
        process.execPath,
        [
          "scripts/smoke.mjs",
          "--executable=" + path.join(candidate, "nonexistent.exe"),
          "--qa-dir=" + qa,
        ],
        { encoding: "utf8", windowsHide: true },
      );
      expect(result.status).toBe(1);
      expect(result.stderr).toContain(message);
    }
  });
});
