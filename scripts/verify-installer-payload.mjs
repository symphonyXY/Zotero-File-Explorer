// 从交付给用户的 NSIS 读取应用负载，整个检查不执行安装器。
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import fs from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { extractFile } from "@electron/asar";

const [installerArg, stageArg, version, reportArg] = process.argv.slice(2);
if (!installerArg || !stageArg || !/^\d+\.\d+\.\d+$/.test(version ?? ""))
  throw Error(
    "Expected installer, existing out subdirectory, version and optional report",
  );
const root = path.resolve(import.meta.dirname, "..");
const installer = path.resolve(installerArg),
  stage = path.resolve(stageArg);
const out = path.join(root, "out");
assert.ok(
  stage.startsWith(out + path.sep),
  "Verification directory must be inside out",
);
assert.equal(
  path.relative(stage, await fs.realpath(stage)),
  "",
  "Linked staging path",
);
assert.ok(
  (await fs.lstat(stage)).isDirectory(),
  "Expected a staging directory",
);
const reportPath = reportArg ? path.resolve(reportArg) : null;
if (reportPath)
  assert.equal(path.dirname(reportPath), stage, "Report must be in staging");
const scratch = await fs.mkdtemp(path.join(stage, "installer-payload-"));
const require = createRequire(import.meta.url);
const sevenZip = path.resolve(
  path.dirname(require.resolve("electron-winstaller/package.json")),
  "vendor",
  "7z.exe",
);
function archive(...args) {
  return execFileSync(sevenZip, args, { windowsHide: true, encoding: "utf8" });
}

assert.match(
  archive("t", installer),
  /^Type = Nsis\r?$/m,
  "Expected offline NSIS container",
);
archive("e", "-y", "-o" + scratch, installer, "$PLUGINSDIR\\app-64.7z");
const payload = path.join(scratch, "app-64.7z");
archive("t", payload); // 7-Zip 校验全部内层文件的 CRC。
const sizes = new Map();
for (const match of archive("l", "-slt", "-ba", payload).matchAll(
  /^Path = (.+)\r?\nSize = (\d+)/gm,
))
  sizes.set(match[1].trimEnd().replaceAll("\\", "/"), Number(match[2]));
const appExe = "Zotero File Explorer.exe";
const requiredFiles = [
  appExe,
  "resources/app.asar",
  "resources/app.ico",
  "resources/app.png",
  "locales/zh-CN.pak",
  "locales/en-US.pak",
  "chrome_100_percent.pak",
  "chrome_200_percent.pak",
  "resources.pak",
  "icudtl.dat",
  "v8_context_snapshot.bin",
  "LICENSE.electron.txt",
  "LICENSES.chromium.html",
];
for (const name of requiredFiles)
  assert.ok(sizes.get(name) > 0, "Missing or empty payload entry: " + name);
archive("e", "-y", "-o" + scratch, payload, "resources\\app.asar", appExe);

const peVersions = JSON.parse(
  execFileSync(
    "powershell.exe",
    [
      "-NoProfile",
      "-NonInteractive",
      "-Command",
      "$ErrorActionPreference='Stop'; " +
        "$installer=(Get-Item -LiteralPath $env:ZFE_PAYLOAD_SETUP).VersionInfo; " +
        "$app=(Get-Item -LiteralPath $env:ZFE_PAYLOAD_APP).VersionInfo; " +
        "@{installer=$installer.FileVersion; installerProduct=$installer.ProductVersion; application=$app.FileVersion; applicationProduct=$app.ProductVersion} | ConvertTo-Json -Compress",
    ],
    {
      windowsHide: true,
      encoding: "utf8",
      env: {
        ...process.env,
        ZFE_PAYLOAD_SETUP: installer,
        ZFE_PAYLOAD_APP: path.join(scratch, appExe),
      },
    },
  ),
);
for (const [name, value] of Object.entries(peVersions))
  assert.ok(
    value === version || value === version + ".0",
    name + " PE version: " + value,
  );

const asar = path.join(scratch, "app.asar");
function contents(name) {
  const bytes = extractFile(asar, path.normalize(name));
  assert.ok(bytes.length, "Empty ASAR entry: " + name);
  return bytes;
}
const manifest = JSON.parse(contents("package.json").toString("utf8"));
assert.equal(manifest.version, version, "Installed package version");
for (const name of [
  manifest.main,
  "out/worker.cjs",
  "out/preload.cjs",
  "LICENSE",
  "THIRD_PARTY_NOTICES.md",
])
  contents(name);
function assetFrom(parent, reference) {
  assert.doesNotMatch(
    reference,
    /^(?:[a-z]+:|[\\/])/i,
    "Expected packaged resource: " + reference,
  );
  return path.posix.join(path.posix.dirname(parent), reference);
}
const htmlName = "out/renderer/index.html";
const html = contents(htmlName).toString("utf8");
const assets = [...html.matchAll(/\b(?:src|href)="([^"]+)"/g)].map((match) =>
  assetFrom(htmlName, match[1]),
);
assert.ok(
  assets.some((name) => name.endsWith(".js")),
  "Missing renderer entry",
);
const fonts = new Set();
for (const asset of assets) {
  const bytes = contents(asset);
  if (!asset.endsWith(".css")) continue;
  for (const match of bytes
    .toString("utf8")
    .matchAll(/url\(["']?([^)"']+\.woff2?)["']?\)/gi)) {
    const name = assetFrom(asset, match[1]);
    assert.match(
      contents(name).toString("ascii", 0, 4),
      /^wOF[2F]$/,
      "Invalid font: " + name,
    );
    fonts.add(name);
  }
}
assert.ok(fonts.size > 0, "Expected local fonts referenced by packaged styles");
const sha256 = createHash("sha256");
for await (const chunk of createReadStream(installer)) sha256.update(chunk);
const result =
  JSON.stringify(
    {
      installer: path.basename(installer),
      sha256: sha256.digest("hex"),
      peVersions,
      asarVersion: manifest.version,
      container: "NSIS",
      payload: "app-64.7z",
      archiveIntegrity: "passed",
      requiredFiles,
      rendererAssets: assets,
      referencedFonts: [...fonts],
      installationExecuted: false,
    },
    null,
    2,
  ) + "\n";
if (reportPath) await fs.writeFile(reportPath, result, { flag: "wx" });
process.stdout.write(result);
