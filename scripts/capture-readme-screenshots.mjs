// Capture real Electron views without DWM transparency, never real library data.
import { _electron as electron } from "playwright-core";
import { build } from "esbuild";
import { createRequire } from "node:module";
import fs from "node:fs/promises";
import path from "node:path";
import assert from "node:assert/strict";
const qa = path.resolve("out/qa");
await fs.mkdir(qa, { recursive: true });
await build({
  entryPoints: ["tests/electron/showcase.ts"],
  outfile: path.join(qa, "showcase.cjs"),
  bundle: true,
  platform: "node",
  format: "cjs",
});
const { seedShowcase } = createRequire(import.meta.url)(
  path.join(qa, "showcase.cjs"),
);
const data = await fs.mkdtemp(path.join(qa, "showcase-data-"));
const sessionsFile = path.join(qa, "showcase-sessions.json");
const sessions = JSON.parse(
  await fs.readFile(sessionsFile, "utf8").catch((e) => {
    if (e.code === "ENOENT") return "[]";
    throw e;
  }),
);
sessions.push(path.relative(process.cwd(), data).replaceAll("\\", "/"));
await fs.writeFile(sessionsFile, JSON.stringify(sessions, null, 2));
await seedShowcase(data);
const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;
const images = path.resolve("docs/screenshots");
await fs.mkdir(images, { recursive: true });
let app;
const errors = [],
  captures = [];
try {
  app = await electron.launch({
    executablePath: (await import("electron")).default,
    args: [
      ".",
      "--smoke",
      "--capture",
      "--data-dir=" + data,
      "--force-device-scale-factor=2",
    ],
    env,
    timeout: 30000,
  });
  await app.firstWindow();
  await app.evaluate(({ BrowserWindow, app }) => {
    const configure = (w) => {
      w.webContents.setBackgroundThrottling(false);
      w.setBackgroundMaterial("none");
      w.setBackgroundColor("#f3f5f9");
    };
    app.on("browser-window-created", (_event, w) => configure(w));
    for (const w of BrowserWindow.getAllWindows()) configure(w);
  });
  let page;
  for (let tries = 0; tries < 100 && !page; tries++) {
    page = app
      .windows()
      .find(
        (p) =>
          p.url() && p.url() !== "about:blank" && !p.url().endsWith("#quick"),
      );
    if (!page) await new Promise((resolve) => setTimeout(resolve, 100));
  }
  assert(page, "Workspace did not open");
  page.on("pageerror", (e) => errors.push(e.message));
  await app.evaluate(({ BrowserWindow }, url) => {
    const w = BrowserWindow.getAllWindows().find(
      (w) => w.webContents.getURL() === url,
    );
    w.setContentSize(1640, 1040);
  }, page.url());
  await page.waitForFunction(() => innerWidth >= 1639 && innerHeight >= 1039);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.getByRole("treegrid").waitFor();
  await page
    .locator(".paper-row")
    .filter({ hasText: "Attention Is All You Need" })
    .click();
  await page.locator(".inline-preview .markdown h1").first().waitFor();
  const capture = async (target, name) => {
    await target.evaluate(() => document.fonts.ready);
    await target.waitForTimeout(400);
    // Native and CSS backing are opaque; retain CSS glass and ambient lighting.
    const file = path.join(images, name);
    await target.screenshot({
      path: file,
      animations: "disabled",
      scale: "device",
    });
    captures.push({
      file: path.relative(process.cwd(), file).replaceAll("\\", "/"),
      ...(await target.evaluate(() => ({
        width: innerWidth,
        height: innerHeight,
        scale: devicePixelRatio,
      }))),
    });
  };
  await capture(page, "workspace-light.png");
  await page
    .locator(".main-actions")
    .getByRole("button", { name: "速览卡片", exact: true })
    .click();
  await page.locator(".blocks-editor").waitFor();
  assert.equal(await page.locator(".card-block").count(), 5);
  for (const index of [3, 4])
    await page
      .locator(".card-block")
      .nth(index)
      .getByRole("button", { name: "折叠模块", exact: true })
      .click();
  await page.locator(".mode-blocks").evaluate((node) => {
    node.scrollTop = 0;
  });
  await capture(page, "studio-blocks.png");
  await page.getByRole("button", { name: "返回文献列表", exact: true }).click();
  await page.getByRole("button", { name: "设置", exact: true }).first().click();
  await page
    .locator(".settings-zone")
    .first()
    .getByRole("combobox")
    .nth(1)
    .selectOption("dark");
  await page.waitForFunction(
    () => document.documentElement.dataset.theme === "dark",
  );
  await capture(page, "settings-dark.png");
  await page.keyboard.press("Escape");
  await page.evaluate(() => window.zfe.call("quick"));
  const quick = app.windows().find((p) => p.url().endsWith("#quick"));
  assert(quick);
  await app.evaluate(
    ({ BrowserWindow }, url) =>
      BrowserWindow.getAllWindows()
        .find((w) => w.webContents.getURL() === url)
        .setContentSize(880, 520),
    quick.url(),
  );
  await quick.waitForFunction(
    () => innerWidth >= 879 && innerWidth <= 880 && innerHeight <= 520,
  );
  quick.on("pageerror", (e) => errors.push(e.message));
  await quick
    .getByRole("textbox", { name: "搜索文献", exact: true })
    .fill("learning");
  await quick.waitForFunction(
    () => document.querySelectorAll(".quick-row").length === 3,
  );
  await capture(quick, "quick-search.png");
  assert.equal(errors.length, 0, errors.join("\n"));
  await fs.copyFile(
    path.join(images, "workspace-light.png"),
    "docs/validation/workspace-light.png",
  );
  await fs.copyFile(
    path.join(images, "studio-blocks.png"),
    "docs/validation/studio.png",
  );
} finally {
  if (app) await app.close();
}
await fs.writeFile(
  path.join(qa, "screenshots.json"),
  JSON.stringify(
    {
      captures,
      errors,
      data: path.relative(process.cwd(), data),
      mode: "isolated opaque native backing; CSS glass retained",
    },
    null,
    2,
  ),
);
console.log(JSON.stringify({ captures, errors }, null, 2));
// Synthetic files are retained until the final preview/Apply maintenance pass.
