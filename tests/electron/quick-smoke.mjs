import assert from "node:assert/strict";
import { verifyPageRaces } from "./page-race-smoke.mjs";

// 在独立 Electron 窗口加载同一套生产界面。合成桥接让测试决定回执顺序，
// 并逐项核对文件请求身份，无需启动系统 PDF 阅读器或触碰真实 Zotero。
export async function verifyQuickSearch(app, url, boot) {
  const nextWindow = app.waitForEvent("window");
  const id = await app.evaluate(({ BrowserWindow }) => {
    const window = new BrowserWindow({
      show: true,
      webPreferences: {
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
      },
    });
    void window.loadURL("about:blank");
    return window.id;
  });
  const page = await nextWindow;
  try {
    await page.addInitScript((boot) => {
      if (location.hash !== "#quick") return;
      const waiting = new Map(),
        actions = [];
      window.probe = { waiting, actions };
      window.zfe = {
        onEvent: () => () => {},
        call: async (command, payload) => {
          if (command === "boot") return boot;
          if (command === "search") {
            if (payload.limit !== 100 || payload.offset !== 0)
              throw Error("unexpected_quick_page");
            if (!payload.text) return { rows: [], total: 0, token: 1 };
            return new Promise((resolve, reject) =>
              waiting.set(payload.text, { resolve, reject }),
            );
          }
          if (command === "file-action") {
            actions.push([payload.action, payload.refs[0].key]);
            if (payload.action === "copy") return { count: 1, issues: [] };
          } else actions.push([command, payload]);
          return true;
        },
      };
    }, boot);
    await page.goto(url.split("#")[0] + "#quick");
    await page.bringToFront();
    const input = page.locator(".quick-search input");
    const actions = () => page.evaluate(() => window.probe.actions);
    const respond = async (text, count = 2) => {
      await page.waitForFunction((key) => window.probe.waiting.has(key), text);
      await page.evaluate(
        ([key, count]) => {
          const query = window.probe.waiting.get(key);
          window.probe.waiting.delete(key);
          if (count < 0) query.reject(Error("search_failed"));
          else {
            const rows = Array.from(
              { length: Math.min(100, count) },
              (_, i) => ({
                instance: "probe",
                library: "user:0",
                key: key + i,
                title: key + i,
                filename: key + ".pdf",
              }),
            );
            query.resolve({ rows, total: count, token: 1 });
          }
        },
        [text, count],
      );
    };
    const selected = () =>
      page.locator(".quick-row.active strong").textContent();
    const waitForActions = (n) =>
      page.waitForFunction((n) => window.probe.actions.length >= n, n);
    await input.fill("A");
    await respond("A");
    await page.getByText("A0", { exact: true }).first().waitFor();
    await input.fill("B");
    await input.press("Control+c");
    await input.press("Enter");
    assert.deepEqual(await actions(), [], "old A must already be ineligible");
    await respond("B");
    await waitForActions(1);
    assert.deepEqual(await actions(), [["copy", "B0"]]);

    await input.fill("C");
    await input.press("Enter");
    await page.waitForFunction(() => window.probe.waiting.has("C"));
    await input.fill("D");
    await input.press("Enter");
    await respond("D");
    await waitForActions(2);
    await respond("C");
    assert.deepEqual(await actions(), [
      ["copy", "B0"],
      ["open", "D0"],
    ]);
    assert.equal(await selected(), "D0");

    for (const [text, cancelKey, count] of [
      ["empty", "", 0],
      ["failed", "", -1],
      ["hide", "Escape", 2],
      ["change-selection", "ArrowDown", 2],
    ]) {
      await input.fill(text);
      await input.press("Enter");
      if (cancelKey) await input.press(cancelKey);
      await respond(text, count);
      if (count > 0)
        await page
          .getByText(text + "0", { exact: true })
          .first()
          .waitFor();
      else if (count < 0)
        await page.locator(".operation-status.error").waitFor();
      else
        await page
          .locator(".quick-empty")
          .getByText("没有匹配的文献", { exact: true })
          .waitFor();
    }
    assert.deepEqual(await actions(), [
      ["copy", "B0"],
      ["open", "D0"],
      ["window", "hide"],
    ]);
    await input.fill("IME");
    await respond("IME");
    await page.getByText("IME0", { exact: true }).first().waitFor();
    const nativeHandling = await input.evaluate((node) => {
      const send = (key, options) =>
        node.dispatchEvent(
          new KeyboardEvent("keydown", {
            key,
            bubbles: true,
            cancelable: true,
            ...options,
          }),
        );
      node.dispatchEvent(
        new CompositionEvent("compositionstart", { bubbles: true }),
      );
      const result = ["ArrowDown", "ArrowUp", "Enter", "Escape"].map((key) =>
        send(key, {}),
      );
      node.dispatchEvent(
        new CompositionEvent("compositionend", { bubbles: true }),
      );
      result.push(
        send("Enter", { isComposing: true }),
        send("Enter", { keyCode: 229 }),
      );
      node.select();
      result.push(send("c", { ctrlKey: true }));
      return result;
    });
    assert(nativeHandling.every(Boolean));
    assert.equal(await selected(), "IME0");
    await input.press("ArrowDown");
    assert.equal(await selected(), "IME1");
    assert.match(
      await page.locator("footer [role=status]").textContent(),
      /IME1.*2.*2/,
    );
    await input.press("Tab");
    await page.keyboard.press("Enter");
    const copyButton = page.locator(".quick-row button").last();
    await copyButton.focus();
    await copyButton.press("Enter");
    await waitForActions(5);
    assert.deepEqual(await actions(), [
      ["copy", "B0"],
      ["open", "D0"],
      ["window", "hide"],
      ["pin", true],
      ["copy", "IME1"],
    ]);
    await input.fill("many");
    await respond("many", 137);
    await page.waitForFunction(() =>
      document
        .querySelector("footer")
        ?.textContent.includes("显示前 100 条，共 137 条"),
    );
    assert.equal(await page.locator(".quick-row").count(), 100);
    await verifyPageRaces(page, url, boot);
  } finally {
    await app.evaluate(
      ({ BrowserWindow }, id) => BrowserWindow.fromId(id)?.destroy(),
      id,
    );
  }
}

export async function verifyQuickClipboard(app, page, checks) {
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
}
