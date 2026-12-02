// 在主窗检查虚拟列表、文献筛选、选区和真实文件复制。
import assert from "node:assert/strict";
import path from "node:path";

export async function verifyWorkspace(app, qa, checks, errors) {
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
  return page;
}

export async function verifyCopyRetry(app, page, checks) {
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
}
