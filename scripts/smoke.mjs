// 实际启动 Electron，在独立测试数据中检查界面/键盘/草稿/CF_HDROP。
import { _electron as electron } from "playwright-core";
import { build } from "esbuild";
import { createRequire } from "node:module";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { clipboardSession } from "../tests/electron/clipboard-session.mjs";
import { verifyNativeIcons } from "../tests/electron/runtime-smoke.mjs";
import {
  verifyWorkspace,
  verifyCopyRetry,
} from "../tests/electron/workspace-smoke.mjs";
import {
  verifyQuickSearch,
  verifyQuickClipboard,
} from "../tests/electron/quick-smoke.mjs";
import {
  verifyTransparency,
  verifySettingsPreview,
} from "../tests/electron/settings-smoke.mjs";
import { verifyStudio } from "../tests/electron/studio-smoke.mjs";

const root = path.resolve(import.meta.dirname, "..");
const out = path.join(root, "out");
const executable = process.argv
  .find((arg) => arg.startsWith("--executable="))
  ?.slice(13);
const qaArg = process.argv.find((arg) => arg.startsWith("--qa-dir="))?.slice(9);
const qa = qaArg === undefined ? path.join(out, "qa") : path.resolve(qaArg);
if (qaArg !== undefined) {
  const relative = path.relative(out, qa).split(path.sep).join("/");
  assert.match(
    relative,
    /^package-[A-Za-z0-9]{6}\/work\/qa$/,
    "Expected the current NSIS session's QA directory",
  );
  const expectedExe = path.join(
    path.dirname(qa),
    "builder",
    "win-unpacked",
    "Zotero File Explorer.exe",
  );
  assert.ok(
    executable && path.relative(expectedExe, executable) === "",
    "QA directory must belong to the tested executable",
  );
} else {
  await fs.mkdir(out, { recursive: true });
  assert.equal(
    path.relative(out, await fs.realpath(out)),
    "",
    "Linked output directory",
  );
  await fs.mkdir(qa, { recursive: true });
}
assert.equal(
  path.relative(qa, await fs.realpath(qa)),
  "",
  "Linked QA directory",
);
await build({
  entryPoints: ["tests/electron/fixtures.ts"],
  outfile: path.join(qa, "fixtures.cjs"),
  bundle: true,
  platform: "node",
  format: "cjs",
});
const { seed } = createRequire(import.meta.url)(path.join(qa, "fixtures.cjs"));
const data = await fs.mkdtemp(path.join(os.tmpdir(), "zfe-smoke-"));
const seeded = await seed(data, 500);
const originalHash = createHash("sha256")
  .update(await fs.readFile(seeded.original))
  .digest("hex");
const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;
const electronPath = executable
  ? undefined
  : (await import("electron")).default;
const launch = () =>
  electron.launch({
    executablePath: executable || electronPath,
    args: [...(executable ? [] : ["."]), "--smoke", "--data-dir=" + data],
    env,
    timeout: 30000,
  });
let app,
  clipboardCheck,
  runtime = {},
  appPid,
  checks = [],
  errors = [];
try {
  app = await launch();
  appPid = app.process().pid;
  // 合成 UI 验收持续采样渲染帧，避免窗口被遮挡时截图的稳定帧等待停滞。
  // 只调整测试实例，不改生产窗口的后台节流和隐藏装饰策略。
  await app.evaluate(({ app, BrowserWindow }) => {
    app.on("browser-window-created", (_event, window) =>
      window.webContents.setBackgroundThrottling(false),
    );
    for (const window of BrowserWindow.getAllWindows())
      window.webContents.setBackgroundThrottling(false);
  });
  clipboardCheck = await clipboardSession(data);
  runtime = await app.evaluate(({ app }) => ({
    version: app.getVersion(),
    packaged: app.isPackaged,
    electron: process.versions.electron,
    chromium: process.versions.chrome,
    node: process.versions.node,
  }));
  assert.equal(
    runtime.version,
    JSON.parse(await fs.readFile("package.json", "utf8")).version,
  );
  assert.equal(runtime.packaged, Boolean(executable));
  await verifyNativeIcons(app, root, checks);
  const page = await verifyWorkspace(app, qa, checks, errors);
  const boot = await page.evaluate(() => window.zfe.call("boot"));
  await verifyQuickSearch(app, page.url(), boot);
  checks.push(
    "quick search identity, deferred actions, IME, native control focus and selected input text",
  );
  checks.push(
    "100-row quick window with hit count, 200-paper IPC pages, retry of the failed offset and late previous page discarded",
  );
  await verifyTransparency(app, page, boot, checks);
  await verifyCopyRetry(app, page, checks);
  await verifySettingsPreview(page, qa, checks);
  await verifyStudio(page, qa, checks);
  await verifyQuickClipboard(app, page, checks);
} catch (e) {
  errors.push(e.stack ?? String(e));
} finally {
  if (app) await app.close().catch(() => {});
}
if (appPid) {
  try {
    process.kill(appPid, 0);
    errors.push("Electron main process remained after close");
  } catch {
    checks.push("Electron main process exited");
  }
}
if (clipboardCheck)
  await clipboardCheck.restore().catch((e) => errors.push(e.message));
// 关闭后验证草稿独立文件，且原始文件内容未变。
const drafts = JSON.parse(
  await fs.readFile(path.join(data, "drafts.json"), "utf8").catch(() => "{}"),
);
if (!Object.values(drafts).some((d) => d.text.includes("持久草稿")))
  errors.push("draft did not persist");
assert.equal(
  createHash("sha256")
    .update(await fs.readFile(seeded.original))
    .digest("hex"),
  originalHash,
);
checks.push("original attachment SHA-256 unchanged");
// Each scenario owns its Electron processes and synthetic profile. Run the
// desktop scenarios sequentially because they share keyboard focus/clipboard.
if (!executable) {
  for (const script of [
    "check-draft-session",
    "check-workspace-session",
    "check-page-session",
  ]) {
    const child = spawn(
      process.execPath,
      [path.join(root, "scripts", script + ".mjs")],
      {
        cwd: root,
        windowsHide: true,
        stdio: "inherit",
      },
    );
    try {
      await new Promise((resolve, reject) => {
        child.once("error", reject);
        child.once("exit", (code) =>
          code === 0 ? resolve() : reject(Error(script + " exited " + code)),
        );
      });
      checks.push(script);
    } catch (e) {
      errors.push(e.message);
    }
  }
}
const report = {
  date: new Date().toISOString(),
  executable: executable ? "packaged" : "development",
  runtime,
  checks,
  errors,
  manual: [
    "Native mouse drag to Explorer/WeChat and Shift modifiers",
    "real Zotero authorization/upload",
    "clean offline PC and DPI 125/150/200%",
  ],
};
await fs.writeFile(
  path.join(qa, executable ? "smoke-packaged.json" : "smoke.json"),
  JSON.stringify(report, null, 2),
);
// 只删除 mkdtemp 亲自创建的目录；绝对边界校验后再清理。
if (
  path.dirname(data) === os.tmpdir() &&
  path.basename(data).startsWith("zfe-smoke-")
)
  await fs.rm(data, { recursive: true, force: true });
console.log(JSON.stringify(report, null, 2));
if (errors.length) process.exitCode = 1;
