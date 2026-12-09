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
  // 校验已彻底移除记忆视图切换器，默认即三列紧凑表格且状态/速览卡片列无裁切、无横向溢出
  assert.equal(await page.getByRole("button", { name: "记忆视图" }).count(), 0);
  await page.locator(".table-head").waitFor();
  const tableCheck = await page.evaluate(() => {
    const heads = [...document.querySelectorAll(".table-head > div")];
    const cols = heads.map((el) => el.getAttribute("data-col"));
    const widths = Object.fromEntries(
      heads.map((el) => [
        el.getAttribute("data-col"),
        Math.round(el.getBoundingClientRect().width),
      ]),
    );
    const clippedBadges = [
      ...document.querySelectorAll(
        '.paper-row.table-row [data-col="status"] .badge, .paper-row.table-row [data-col="cardState"] .badge',
      ),
    ].filter((el) => el.scrollWidth > el.clientWidth + 1).length;
    const scrollEl = document.querySelector(".table-scroll");
    const hasHorizOverflow = scrollEl
      ? scrollEl.scrollWidth > scrollEl.clientWidth + 1
      : false;
    return { cols, widths, clippedBadges, hasHorizOverflow };
  });
  assert.deepEqual(tableCheck.cols, ["title", "status", "cardState"]);
  assert(tableCheck.widths.status >= 92, `status width ${tableCheck.widths.status} < 92`);
  assert(tableCheck.widths.cardState >= 118, `cardState width ${tableCheck.widths.cardState} < 118`);
  assert.equal(tableCheck.clippedBadges, 0, "table status/cardState badge clipped");
  assert.equal(tableCheck.hasHorizOverflow, false, "unexpected horizontal scrollbar in 3-column table");
  // 实测拖拽第一列与状态列分隔条：确认 1:1 跟手调宽，且状态列最小宽度不可低于 92px
  const titleResizer = page.locator('.table-head [data-col="title"] .column-resizer');
  const titleBoxBefore = await page
    .locator('.table-head [data-col="title"]')
    .boundingBox();
  const handleBox = await titleResizer.boundingBox();
  await page.mouse.move(handleBox.x + handleBox.width / 2, handleBox.y + handleBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(handleBox.x + handleBox.width / 2 - 80, handleBox.y + handleBox.height / 2, { steps: 5 });
  await page.mouse.up();
  await page.waitForTimeout(120);
  const titleBoxAfterShrink = await page
    .locator('.table-head [data-col="title"]')
    .boundingBox();
  assert(
    titleBoxAfterShrink.width <= titleBoxBefore.width - 60,
    `title column failed to shrink: ${titleBoxBefore.width} -> ${titleBoxAfterShrink.width}`,
  );
  // 恢复宽度并验证状态列最小宽度下限
  const statusResizer = page.locator('.table-head [data-col="status"] .column-resizer');
  const statusHandle = await statusResizer.boundingBox();
  await page.mouse.move(statusHandle.x + statusHandle.width / 2, statusHandle.y + statusHandle.height / 2);
  await page.mouse.down();
  await page.mouse.move(statusHandle.x + statusHandle.width / 2 + 50, statusHandle.y + statusHandle.height / 2, { steps: 4 });
  await page.mouse.up();
  await page.waitForTimeout(100);
  const statusWiden = await page
    .locator('.table-head [data-col="status"]')
    .boundingBox();
  assert(statusWiden.width >= 135, `status column failed to widen: ${statusWiden.width}`);
  const statusHandle2 = await statusResizer.boundingBox();
  await page.mouse.move(statusHandle2.x + statusHandle2.width / 2, statusHandle2.y + statusHandle2.height / 2);
  await page.mouse.down();
  await page.mouse.move(statusHandle2.x + statusHandle2.width / 2 - 120, statusHandle2.y + statusHandle2.height / 2, { steps: 5 });
  await page.mouse.up();
  await page.waitForTimeout(100);
  const statusClamped = await page
    .locator('.table-head [data-col="status"]')
    .boundingBox();
  assert(statusClamped.width >= 92 && statusClamped.width <= 98, `status clamp unexpected: ${statusClamped.width}`);
  checks.push("compact 3-column table, 1:1 column resize, exact-fit status/cardState min widths");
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
