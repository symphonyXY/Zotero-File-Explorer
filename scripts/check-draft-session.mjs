// Exercise the normal renderer, worker and quit path in two Electron processes.
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import { once } from "node:events";
import {
  launchSession,
  seedSession,
} from "../tests/electron/workspace-session.mjs";
const requests = [];
const server = http.createServer((req, res) => {
  requests.push([req.method, req.url]);
  res.writeHead(403).end();
});
server.listen(0, "127.0.0.1");
await once(server, "listening");
const { data } = await seedSession(
  "draft-session-",
  2,
  `http://127.0.0.1:${server.address().port}/api/`,
);
const papers = [
  {
    key: "P0000000",
    title: "Attention Is All You Need",
    attachment: "CARD0001",
  },
  {
    key: "P0000001",
    title: "Deep Residual Learning for Image Recognition",
    attachment: "CARD0002",
  },
];
const initial = papers.map((p) => ({
  attachment: p.attachment,
  baseMd5: "",
  text: "# " + p.key,
  creating: false,
  confirmedKeys: [],
}));
const id = (p) => JSON.stringify(["synthetic-instance", "user:0", p.key]);
const filename = path.join(data, "drafts.json");
const text = [
  "# 第一篇\n\n保留前导空格、尾空行。\n  α\n",
  "# 第二篇\n\n段落二  , 🧪\n\n",
];
let app, page;
const editor = () =>
  page.getByRole("textbox", { name: "Markdown 正文", exact: true });
const button = (name, scope = page) =>
  scope.getByRole("button", { name, exact: true });

async function launch() {
  ({ app, page } = await launchSession(data));
  await page.locator(".paper-row").first().waitFor();
}
async function openPaper(p) {
  await page.locator(".paper-row").filter({ hasText: p.title }).click();
  await button("速览卡片", page.locator(".main-actions")).click();
  await page.getByRole("heading", { name: p.title, exact: true }).waitFor();
  await button("分屏编辑").click();
}
async function selectTab(p) {
  await page
    .locator(".workbench-tab button")
    .filter({ hasText: p.title })
    .click();
  await page.getByRole("heading", { name: p.title, exact: true }).waitFor();
}
async function quit() {
  const closed = app.waitForEvent("close", { timeout: 20000 });
  await page.evaluate(() => {
    void window.zfe.call("window", "quit");
  });
  await closed;
  app = page = null;
}
// Reapply this synthetic profile's existing settings. Its worker-side
// validation and persistence use the same serial queue as card-save.
async function drain() {
  await page.evaluate(async () => {
    const { settings } = await window.zfe.call("boot");
    await window.zfe.call("settings", settings);
  });
}
try {
  await fs.writeFile(
    filename,
    JSON.stringify(
      Object.fromEntries(papers.map((p, i) => [id(p), initial[i]])),
    ),
  );
  await launch();
  await openPaper(papers[0]);
  assert.equal(await editor().inputValue(), initial[0].text);
  // Positive control: the visible studio sends exactly one request to our
  // local service. The deliberately denied response prevents any upload.
  await Promise.all([
    once(server, "request", { signal: AbortSignal.timeout(10000) }),
    page.keyboard.press("Control+s"),
  ]);
  await drain();
  assert.deepEqual(requests, [["GET", "/api/users/0/items/P0000000"]]);
  await page.locator(".back-btn").click();
  await page.keyboard.press("Control+s");
  await drain();
  assert.equal(
    requests.length,
    1,
    "Ctrl+S submitted a card behind the library",
  );
  await openPaper(papers[1]);
  await button("设置").first().click();
  await page.getByRole("dialog").waitFor();
  await page.keyboard.press("Control+s");
  await drain();
  assert.equal(requests.length, 1, "Ctrl+S submitted a card behind Settings");
  await page.keyboard.press("Escape");
  await selectTab(papers[0]);

  // Inside this synthetic profile only, a directory at the destination makes
  // the atomic draft rename fail on Windows. The prior legacy file stays intact.
  const originalDrafts = path.join(data, "previous-drafts.json");
  await fs.rename(filename, originalDrafts);
  await fs.mkdir(filename);
  await editor().fill(text[0]);
  await button("重试本地保存").waitFor();
  assert.equal(await editor().inputValue(), text[0]);
  // Capture text at Electron's clipboard boundary without replacing the user's
  // system clipboard. This test instance uses no other clipboard operations.
  await app.evaluate(({ clipboard }) => {
    clipboard.writeText = (value) => {
      globalThis.copiedDraft = value;
    };
  });
  await button("复制 Markdown").click();
  assert.equal(await app.evaluate(() => globalThis.copiedDraft), text[0]);
  await selectTab(papers[1]);
  assert.equal(await editor().inputValue(), initial[1].text);
  assert.equal(await button("重试本地保存").count(), 0);
  await button("纯净阅读").click();
  await page.keyboard.press("Control+s");
  await drain();
  assert.equal(requests.length, 1, "Read mode submitted a note");
  await button("分屏编辑").click();
  // The same close-to-tray path must hide even with a draft that cannot be
  // written. A normal quit below, using exactly that draft, must be refused.
  await page.evaluate(async () => {
    const { settings } = await window.zfe.call("boot");
    await window.zfe.call("settings", { ...settings, closeToTray: true });
    await window.zfe.call("window", "close");
  });
  assert.equal(
    await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()
        .find((w) => !w.webContents.getURL().endsWith("#quick"))
        .isVisible(),
    ),
    false,
  );
  await page.evaluate(() => window.zfe.call("window", "main"));
  await page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const timeout = setTimeout(
          () => reject(Error("Quit did not cancel")),
          10000,
        );
        const off = window.zfe.onEvent((event) => {
          if (event.type === "quit-cancelled") {
            clearTimeout(timeout);
            off();
            resolve();
          }
        });
        void window.zfe.call("window", "quit").catch(reject);
      }),
  );
  // Quit must be cancelled and the failed card must be available for recovery.
  await page
    .getByRole("heading", { name: papers[0].title, exact: true })
    .waitFor();
  assert.equal(await editor().inputValue(), text[0]);
  await fs.rmdir(filename);
  await fs.rename(originalDrafts, filename);
  await button("重试本地保存").click();
  await page.locator(".draft-status").filter({ hasText: "已存本机" }).waitFor();
  let disk = JSON.parse(await fs.readFile(filename, "utf8"));
  assert.equal(disk[id(papers[0])].text, text[0]);
  assert.equal(disk[id(papers[1])].text, initial[1].text);

  await selectTab(papers[1]);
  await editor().fill(text[1]);
  await selectTab(papers[0]);
  text[0] += "\n最后修改。\n";
  await editor().fill(text[0]);
  // No debounce or status wait between the final keystroke and a normal quit.
  await quit();
  disk = JSON.parse(await fs.readFile(filename, "utf8"));
  for (const [i, p] of papers.entries())
    assert.equal(disk[id(p)].text, text[i]);
  await launch();
  for (const [i, p] of papers.entries()) {
    await openPaper(p);
    assert.equal(await editor().inputValue(), text[i]);
    await page.locator(".back-btn").click();
  }
  await quit();
  assert.equal(requests.length, 1);
  console.log(
    "Passed: scoped Ctrl+S, failed quit and original-card retry, two exact drafts recovered after process restart.",
  );
} finally {
  if (app) {
    // Only for failed assertions: terminate this test child without waiting on
    // a deliberately failing draft. Successful runs always use normal quit.
    await app
      .evaluate(({ app }) => {
        setImmediate(() => app.exit(1));
      })
      .catch(() => {});
    await app.close().catch(() => {});
  }
  server.close();
}
