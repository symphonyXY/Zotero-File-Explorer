// 离线 NSIS：先完成构建与封装自测，再原子替换唯一成品并清除中间产物。
import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { cleanup } from "./safe-clean.mjs";
import {
  checksumName,
  installerName,
  writeReleaseChecksums,
} from "./release-checksums.mjs";
const root = process.cwd(),
  output = path.resolve("out/package"),
  release = path.resolve("release"),
  exe = path.join(output, installerName);
const env = { ...process.env, CSC_IDENTITY_AUTO_DISCOVERY: "false" };
delete env.ELECTRON_RUN_AS_NODE;
function run(args) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, args, {
      env,
      stdio: "inherit",
      windowsHide: true,
    });
    child.on("error", reject);
    child.on("exit", (code) =>
      code === 0
        ? resolve()
        : reject(Error("Build step failed: " + args.join(" "))),
    );
  });
}
await run(["node_modules/typescript/bin/tsc", "--noEmit"]);
await run(["node_modules/vitest/vitest.mjs", "run"]);
await run(["scripts/notices.mjs"]);
await run(["scripts/build-installer-assets.mjs"]);
await run(["scripts/build.mjs"]);
await run([
  "node_modules/electron-builder/cli.js",
  "--win",
  "nsis",
  "--x64",
  "--publish",
  "never",
  "--config.directories.output=" + output,
]);
if ((await fs.stat(exe)).size < 40 * 1024 * 1024)
  throw Error("Incomplete installer");
await run([
  "scripts/smoke.mjs",
  "--executable=" +
    path.join(output, "win-unpacked", "Zotero File Explorer.exe"),
]);
await fs.mkdir(release, { recursive: true });
const final = path.join(release, installerName);
await fs.copyFile(exe, final + ".tmp");
await fs.rename(final + ".tmp", final);
const { sha256: hash } = await writeReleaseChecksums(release);
await fs.mkdir("docs/validation", { recursive: true });
await fs.writeFile(
  "docs/validation/installer.json",
  JSON.stringify(
    {
      date: new Date().toISOString().slice(0, 10),
      version: JSON.parse(await fs.readFile("package.json", "utf8")).version,
      filename: "release/ZoteroFileExplorer-Setup.exe",
      bytes: (await fs.stat(final)).size,
      sha256: hash,
      checksumFile: "release/" + checksumName,
      signature: "unsigned",
      offlineNsis: true,
    },
    null,
    2,
  ),
);
for (const name of [
  "smoke.json",
  "smoke-packaged.json",
  "performance.json",
  "workspace-light.png",
  "settings-dark.png",
  "studio.png",
])
  try {
    await fs.copyFile(
      path.join("out/qa", name),
      path.join("docs/validation", name),
    );
  } catch {}
const generated = ["out"];
for (const legacy of [
  "dist",
  "release/win-unpacked",
  "release/builder-effective-config.yaml",
  "release/latest.yml",
  "release/ZoteroFileExplorer-Setup.exe.blockmap",
]) {
  try {
    await fs.lstat(legacy);
    generated.push(legacy);
  } catch {}
}
// 首次迁移时 dist 仍是旧版交付，留给用户已授权的迁移清单处理。
const existingDist = generated.indexOf("dist");
if (
  existingDist >= 0 &&
  !(await fs.readFile("AGENTS.md", "utf8")).includes(
    "Electron development rules",
  )
)
  generated.splice(existingDist, 1);
await cleanup(
  generated,
  "Verified NSIS intermediate output; installer copied and smoke-tested",
  { apply: true, label: "package" },
);
const names = await fs.readdir(release);
const version = JSON.parse(await fs.readFile("package.json", "utf8")).version;
const sourceName = `ZoteroFileExplorer-Source-${version}.zip`;
const sourceChecksumName = sourceName + ".sha256";
const allowed = new Set([
  installerName,
  checksumName,
  sourceName,
  sourceChecksumName,
]);
if (
  ![installerName, checksumName].every((name) => names.includes(name)) ||
  names.some((name) => !allowed.has(name)) ||
  names.includes(sourceName) !== names.includes(sourceChecksumName)
)
  throw Error(
    "Unexpected release files retained for review: " + names.join(", "),
  );
console.log("Offline installer ready: " + final + "\nSHA256 " + hash);
