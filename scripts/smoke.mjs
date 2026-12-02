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
import { verifyQuickSearch } from "../tests/electron/quick-smoke.mjs";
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
  const iconCheck = await app.evaluate(({ app, nativeImage, Tray }) => {
    const root = app.isPackaged
      ? process.resourcesPath
      : app.getAppPath() + "/assets/icons";
    for (const name of ["app.ico", "app.png"]) {
      const file = root + "/" + name;
      const image = nativeImage.createFromPath(file);
      if (image.isEmpty()) throw Error("Empty native icon: " + name);
      if (name === "app.png" && image.getSize().width !== 512)
        throw Error("Invalid main PNG dimensions");
    }
    // 与生产窗口和托盘相同，直接把多帧彩色 ICO 路径交给 Windows。
    const probe = new Tray(root + "/app.ico");
    try {
      if (probe.isDestroyed())
        throw Error("Color app icon tray creation failed");
    } finally {
      probe.destroy();
    }
    return { root };
  });
  for (const name of ["app.ico", "app.png"])
    assert.equal(
      createHash("sha256")
        .update(await fs.readFile(path.join(iconCheck.root, name)))
        .digest("hex"),
      createHash("sha256")
        .update(await fs.readFile(path.join(root, "assets/icons", name)))
        .digest("hex"),
    );
  checks.push(
    "approved app icon hashes, native icon loading and native Tray creation with the taskbar color ICO",
  );
  // 主窗和隐藏快捷窗可并发加载，不能把第一个完成加载的窗口当作主窗。
  await app.firstWindow();
  let page;
  const windowDeadline = Date.now() + 30000;
  while (!page && Date.now() < windowDeadline) {
    page = app.windows().find((candidate) => {
      const url = candidate.url();
      return url && url !== "about:blank" && new URL(url).hash !== "#quick";
    });
    if (!page) await new Promise((resolve) => setTimeout(resolve, 50));
  }
  assert(page, "Main workspace window did not load (quick window excluded)");
  checks.push(
    "main workspace selected by URL, independent of quick-window loading order",
  );
  await page.emulateMedia({ reducedMotion: "reduce" });
  page.on("pageerror", (e) => errors.push(e.message));
  await page.getByRole("treegrid").waitFor();
  await page.waitForFunction(
    () => document.querySelectorAll(".paper-row").length > 0,
  );
  assert((await page.locator(".paper-row").count()) < 45);
  checks.push("500 papers virtualized");
  for (const selector of [
    ".side-item",
    ".collection-line",
    ".collection-name",
    ".unfiled",
    ".side-bottom > .btn",
    ".side-tools .btn",
  ]) {
    assert.equal(
      await page
        .locator(selector)
        .first()
        .evaluate((node) => getComputedStyle(node).fontSize),
      "14px",
      selector,
    );
  }
  checks.push("sidebar clickable items uniformly 14px");
  assert.equal(
    await page
      .locator(".dynamic-pill, .pill-wrap, .pill-popover, .tint-control")
      .count(),
    0,
  );
  assert.equal(await page.getByRole("slider").count(), 0);
  checks.push("no atomic island or transparency control on initial workspace");
  await page.locator(".paper-row").first().click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(qa, "workspace-light.png") });
  await page.keyboard.press("Control+f");
  await page
    .getByRole("textbox", { name: "搜索文献", exact: true })
    .fill('"Attention Is All You Need"');
  await page.waitForFunction(() =>
    [...document.querySelectorAll(".title-cell strong")].every((n) =>
      n.textContent.includes("Attention Is All You Need"),
    ),
  );
  checks.push("quoted search and Ctrl+F");
  const first = page.locator(".paper-row").first();
  await first.click();
  await page.keyboard.press("Control+c");
  await page.waitForFunction(() =>
    document.querySelector(".operation-status")?.textContent.includes("已复制"),
  );
  checks.push("real CF_HDROP written and verified in PowerShell");
  await page.locator(".expand-btn").first().click();
  await page
    .locator(".attachment-row")
    .filter({ hasText: "paper.dual.pdf" })
    .first()
    .click({ modifiers: ["Control"] });
  assert.equal(await page.locator(".paper-row.selected").count(), 2);
  await page.keyboard.press("Control+c");
  await page.waitForFunction(() =>
    document
      .querySelector(".operation-status")
      ?.textContent.includes("已复制 2"),
  );
  checks.push("Ctrl multi-selection and two-file CF_HDROP");
  await page.locator(".filter-row .clear-filter").click();
  await page.waitForTimeout(250);
  await page.locator(".paper-row").first().click();
  await page.locator(".expand-btn").first().click();
  await page.waitForFunction(
    () => document.querySelectorAll(".attachment-row").length > 0,
  );
  checks.push("attachment expansion and row selection");
  const boot = await page.evaluate(() => window.zfe.call("boot"));
  await verifyQuickSearch(app, page.url(), boot);
  checks.push(
    "quick search identity, deferred actions, IME, native control focus and selected input text",
  );
  checks.push(
    "100-row quick window with hit count, 200-paper IPC pages, retry of the failed offset and late previous page discarded",
  );
  await page.bringToFront();
  const sendSystem = async (system) =>
    app.evaluate(({ BrowserWindow }, data) => {
      for (const win of BrowserWindow.getAllWindows())
        win.webContents.send("zfe:event", { type: "system", data });
    }, system);
  // 可复现的界面内材质检查，不修改 Windows 的用户偏好。
  await sendSystem({ ...boot.system, transparent: true });
  const settingsButton = () =>
    page.getByRole("button", { name: "设置", exact: true }).first();
  const setTransparency = async (value) => {
    await settingsButton().click();
    const slider = page.getByRole("slider", {
      name: "界面通透度",
      exact: true,
    });
    await slider.focus();
    await slider.press(value === 0 ? "Home" : "End");
    assert.equal(Number(await slider.inputValue()), value);
    await page.getByRole("button", { name: "保存", exact: true }).click();
    await page.getByRole("dialog").waitFor({ state: "detached" });
    assert.equal(
      (await page.evaluate(() => window.zfe.call("boot"))).settings.glass,
      100 - value,
    );
  };
  // The title bar has a fixed screen region. Capturing that region avoids
  // locator scroll/stability waits on occluded Windows compositor surfaces,
  // while retaining the same real pixel comparison for both glass endpoints.
  const titlebarShot = async () => {
    const clip = await page.locator(".titlebar").boundingBox();
    assert(clip, "Title bar bounds unavailable");
    return page.screenshot({ clip, animations: "disabled" });
  };
  await setTransparency(0);
  const solidShot = await titlebarShot();
  const solidColor = await page
    .locator(".library-main")
    .evaluate((node) => getComputedStyle(node).backgroundColor);
  await setTransparency(100);
  const clearShot = await titlebarShot();
  const clearColor = await page
    .locator(".library-main")
    .evaluate((node) => getComputedStyle(node).backgroundColor);
  assert.notEqual(clearColor, solidColor);
  const visual = await page.evaluate(
    async ([solid, clear]) => {
      const decode = async (data) => {
        const bitmap = await createImageBitmap(
          new Blob([new Uint8Array(data)], { type: "image/png" }),
        );
        const canvas = document.createElement("canvas");
        canvas.width = bitmap.width;
        canvas.height = bitmap.height;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(bitmap, 0, 0);
        bitmap.close();
        return ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      };
      const a = await decode(solid),
        b = await decode(clear);
      if (a.length !== b.length) throw Error("Screenshot dimensions changed");
      let difference = 0,
        changed = 0;
      for (let i = 0; i < a.length; i += 4) {
        const delta =
          (Math.abs(a[i] - b[i]) +
            Math.abs(a[i + 1] - b[i + 1]) +
            Math.abs(a[i + 2] - b[i + 2])) /
          3;
        difference += delta;
        if (delta > 6) changed++;
      }
      return {
        meanRgbDifference: difference / (a.length / 4),
        changedPixelRatio: changed / (a.length / 4),
      };
    },
    [[...solidShot], [...clearShot]],
  );
  assert(
    visual.meanRgbDifference > 3 && visual.changedPixelRatio > 0.2,
    JSON.stringify(visual),
  );
  checks.push({
    transparencyVisualDifference: visual,
    solidColor,
    clearColor,
    nativeDesktopMaterial: boot.system.material,
  });
  await page.evaluate(() => window.zfe.call("quick"));
  const previewQuick = app.windows().find((p) => p.url().endsWith("#quick"));
  assert(previewQuick);
  await previewQuick.waitForFunction(
    () =>
      document.documentElement.style.getPropertyValue("--glass-alpha") ===
      "0.16",
  );
  await previewQuick.keyboard.press("Escape");
  await page.bringToFront();
  await sendSystem({ ...boot.system, transparent: true });
  await settingsButton().click();
  const tint = page.getByRole("slider", { name: "界面通透度", exact: true });
  await tint.focus();
  await tint.press("Home");
  await page.keyboard.press("Escape");
  await page.waitForFunction(
    () =>
      document.documentElement.style.getPropertyValue("--glass-alpha") ===
      "0.16",
  );
  assert.equal(
    (await page.evaluate(() => window.zfe.call("boot"))).settings.glass,
    0,
  );
  await settingsButton().click();
  await sendSystem({ ...boot.system, transparent: false, material: false });
  await page.getByText("系统已关闭透明效果", { exact: false }).waitFor();
  assert.equal(
    await page
      .locator(".sidebar")
      .evaluate((node) => getComputedStyle(node).backdropFilter),
    "none",
  );
  assert.equal(
    await page
      .locator(".ambient")
      .evaluate((node) => getComputedStyle(node).display),
    "none",
  );
  await page.keyboard.press("Escape");
  await page.evaluate(
    (settings) => window.zfe.call("settings", settings),
    boot.settings,
  );
  await sendSystem(boot.system);
  checks.push(
    "transparency 0/100 visible pixels, saved values, quick window propagation, cancel rollback and system solid fallback",
  );
  await app.evaluate(({ BrowserWindow }) => {
    for (const win of BrowserWindow.getAllWindows())
      win.webContents.send("zfe:event", {
        type: "feedback",
        data: { kind: "error", message: "clipboard_failed", retry: "copy" },
      });
  });
  await page
    .locator(".operation-status")
    .getByRole("button", { name: "重试", exact: true })
    .click();
  await page.waitForFunction(() =>
    document.querySelector(".operation-status")?.textContent.includes("已复制"),
  );
  checks.push("ordinary status bar copy-error retry");
  await page.getByRole("button", { name: "设置", exact: true }).first().click();
  await page.getByRole("dialog", { name: "设置", exact: true }).waitFor();
  await page
    .locator(".settings-zone")
    .first()
    .getByRole("combobox")
    .first()
    .selectOption("en");
  await page
    .locator(".settings-zone")
    .first()
    .getByRole("combobox")
    .nth(1)
    .selectOption("dark");
  await page.screenshot({ path: path.join(qa, "settings-dark.png") });
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => document.documentElement.lang === "zh-CN");
  checks.push("settings live preview, language, theme, Escape rollback");
  const target = {
    instance: "synthetic-instance",
    library: "user:0",
    key: "P0000000",
  };
  await page.evaluate(async (target) => {
    const draft = {
      attachment: "CARD0001",
      baseMd5: "",
      text: "# 自动恢复草稿\n\n保留多卡工作台内容。",
      creating: false,
      confirmedKeys: [],
    };
    await window.zfe.call("draft", { target, draft });
  }, target);
  await page
    .getByRole("textbox", { name: "搜索文献", exact: true })
    .fill('"Attention Is All You Need"');
  await page.waitForTimeout(250);
  await page.locator(".paper-row").first().click();
  // 通过卡片筛选定位固定身份，再从实际按钮进入工作室。
  await page.getByRole("button", { name: "已有速览卡", exact: true }).click();
  await page.waitForTimeout(250);
  await page.locator(".paper-row").first().click();
  await page
    .locator(".main-actions")
    .getByRole("button", { name: "速览卡片", exact: true })
    .click();
  await page.locator(".blocks-editor").waitFor();
  assert.equal(await page.locator(".card-block").count(), 1);
  assert(
    (
      await page
        .getByRole("textbox", { name: "模块正文", exact: true })
        .inputValue()
    ).includes("保留多卡工作台内容"),
  );
  // Edit blocks, collapse and reorder, then verify the same draft in each mode.
  await page
    .getByRole("textbox", { name: "模块标题", exact: true })
    .fill("持久草稿");
  await page
    .getByRole("textbox", { name: "模块正文", exact: true })
    .fill("Smoke test body.");
  await page.getByRole("button", { name: "新增空白块", exact: true }).click();
  await page
    .getByRole("textbox", { name: "模块标题", exact: true })
    .nth(1)
    .fill("第二节");
  await page
    .getByRole("button", { name: "上移模块", exact: true })
    .nth(1)
    .click();
  assert.equal(
    await page
      .getByRole("textbox", { name: "模块标题", exact: true })
      .first()
      .inputValue(),
    "第二节",
  );
  await page.getByRole("button", { name: "全部折叠", exact: true }).click();
  assert.equal(
    await page.getByRole("textbox", { name: "模块正文", exact: true }).count(),
    0,
  );
  await page.getByRole("button", { name: "全部展开", exact: true }).click();
  await page
    .getByRole("button", { name: "删除模块", exact: true })
    .first()
    .click();
  await page
    .getByRole("button", { name: "插入常用模块", exact: true })
    .first()
    .click();
  await page
    .locator(".module-menu")
    .getByRole("button", { name: "研究问题", exact: true })
    .click();
  await page.locator(".card-block").nth(1).waitFor();
  assert.equal(await page.locator(".card-block").count(), 2);
  await page.getByRole("button", { name: "插入文献信息", exact: true }).click();
  // The Markdown-to-block projection runs in a React effect. Wait for the
  // inserted block rather than racing the next render after the click.
  await page.locator(".card-block").nth(2).waitFor();
  assert.equal(await page.locator(".card-block").count(), 3);
  await page.getByRole("button", { name: "分屏编辑", exact: true }).click();
  const editor = page.getByRole("textbox", {
    name: "Markdown 正文",
    exact: true,
  });
  const blockMarkdown = await editor.inputValue();
  assert(blockMarkdown.includes("# 持久草稿\n\nSmoke test body."));
  assert(blockMarkdown.includes("# 文献基础信息"));
  await page.getByRole("button", { name: "分块卡片", exact: true }).click();
  await page.getByRole("button", { name: "分屏编辑", exact: true }).click();
  assert.equal(await editor.inputValue(), blockMarkdown);
  const finalDraft =
    "---\ncard_type: explorer-paper-card\nschema_version: 1\n---\n\n# 持久草稿\n\nSmoke test body.\n\n<script>window.__unsafe=true</script>\n\n![remote](https://example.com/tracker.png)";
  await editor.fill(finalDraft);
  // Cursor insertion and the complete formatting toolbar stay keyboard-accessible.
  await editor.evaluate((area) =>
    area.setSelectionRange(area.value.length, area.value.length),
  );
  await page
    .locator(".markdown-toolbar")
    .getByRole("button", { name: "插入文献信息", exact: true })
    .click();
  assert((await editor.inputValue()).startsWith(finalDraft));
  assert.equal(await page.locator(".markdown-toolbar .icon-btn").count(), 12);
  await editor.fill(finalDraft);
  await page.getByRole("button", { name: "模板", exact: true }).click();
  await page.getByRole("button", { name: "深度精读", exact: true }).click();
  await page.getByRole("button", { name: "应用模板", exact: true }).click();
  await page.locator(".template-confirm").waitFor();
  assert.equal(await editor.inputValue(), finalDraft);
  await page.getByRole("button", { name: "追加到末尾", exact: true }).click();
  assert((await editor.inputValue()).startsWith(finalDraft));
  assert.equal((await editor.inputValue()).match(/card_type:/g).length, 1);
  await editor.fill(finalDraft);
  await page.getByRole("button", { name: "模板", exact: true }).click();
  await page
    .getByRole("textbox", { name: "自定义模板名称", exact: true })
    .fill("Smoke custom");
  await page
    .getByRole("button", { name: "存为自定义模板", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Smoke custom", exact: true })
    .waitFor();
  // Existing notes remain protected even when they equal a saved template.
  await page.getByRole("button", { name: "应用模板", exact: true }).click();
  await page.locator(".template-confirm").waitFor();
  assert.equal(await editor.inputValue(), finalDraft);
  await page
    .locator(".template-confirm")
    .getByRole("button", { name: "取消", exact: true })
    .click();
  await page.getByRole("button", { name: "设为默认", exact: true }).click();
  await page.waitForFunction(async () =>
    (await window.zfe.call("boot")).settings.defaultCardTemplate.startsWith(
      "custom-",
    ),
  );
  await page.reload();
  await page.getByRole("treegrid").waitFor();
  const savedSettings = await page.evaluate(() => window.zfe.call("boot"));
  assert.equal(savedSettings.settings.customCardTemplates.length, 1);
  assert.equal(
    savedSettings.settings.defaultCardTemplate,
    savedSettings.settings.customCardTemplates[0].id,
  );
  await page
    .getByRole("textbox", { name: "搜索文献", exact: true })
    .fill('"Attention Is All You Need"');
  await page.getByRole("button", { name: "已有速览卡", exact: true }).click();
  await page.waitForTimeout(250);
  await page.locator(".paper-row").first().click();
  await page
    .locator(".main-actions")
    .getByRole("button", { name: "速览卡片", exact: true })
    .click();
  await page.locator(".blocks-editor").waitFor();
  await page.getByRole("button", { name: "模板", exact: true }).click();
  await page
    .getByRole("button", { name: "删除自定义模板", exact: true })
    .click();
  await page.waitForFunction(
    async () =>
      (await window.zfe.call("boot")).settings.defaultCardTemplate === "quick",
  );
  await page.getByRole("button", { name: "模板", exact: true }).click();
  await page.getByRole("button", { name: "分屏编辑", exact: true }).click();
  assert.equal(
    await page
      .getByRole("textbox", { name: "Markdown 正文", exact: true })
      .inputValue(),
    finalDraft,
  );
  await page.getByRole("button", { name: "纯净阅读", exact: true }).click();
  await page
    .locator(".preview-pane h1")
    .filter({ hasText: "持久草稿" })
    .waitFor();
  assert.equal(
    await page.locator(".preview-pane img, .preview-pane script").count(),
    0,
  );
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(qa, "studio.png") });
  checks.push(
    "block editing/reorder/collapse/delete, modules and metadata, exact mode roundtrip, split toolbar, template confirmation/append, custom template persistence/default/delete, safe reading",
  );
  await page.keyboard.press("Escape");
  const security = await page.evaluate(() => ({
    node: typeof window.require,
    bridge: typeof window.zfe.call,
    unsafe: window.__unsafe ?? false,
  }));
  assert.equal(security.node, "undefined");
  assert.equal(security.unsafe, false);
  checks.push("isolated preload and no Markdown script execution");
  await page.evaluate(() => window.zfe.call("quick"));
  const quickPage = app.windows().find((p) => p.url().endsWith("#quick"));
  assert(quickPage);
  await quickPage
    .getByRole("textbox", { name: "搜索文献", exact: true })
    .waitFor();
  await quickPage
    .getByRole("textbox", { name: "搜索文献", exact: true })
    .fill("residual");
  await quickPage.waitForTimeout(250);
  await quickPage.keyboard.press("ArrowDown");
  await quickPage.keyboard.press("Control+c");
  await quickPage.waitForFunction(() =>
    document.querySelector(".operation-status")?.textContent.includes("已复制"),
  );
  await quickPage.keyboard.press("Escape");
  checks.push("independent Spotlight search, keyboard copy and Escape");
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
