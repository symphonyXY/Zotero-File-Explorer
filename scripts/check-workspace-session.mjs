import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { clipboardSession } from "../tests/electron/clipboard-session.mjs";
import { createHash } from "node:crypto";
import {
  launchSession,
  seedSession,
} from "../tests/electron/workspace-session.mjs";

const { data, snapshot, original, translation } = await seedSession(
  "workspace-session-",
  48,
);
const folder = path.dirname(original);
const second = path.join(folder, "B 第二篇.pdf");
const missing = path.join(folder, "C 找不到.pdf");
const repaired = path.join(folder, "C 重新定位.pdf");
const otherMissing = path.join(folder, "D 不可用.pdf");
await fs.copyFile(original, second);
await fs.copyFile(original, repaired);
const records = snapshot.records["user:0"];
const paperTitle = (i) => "QA paper " + String(i).padStart(2, "0");
for (const p of records.filter((r) => r.key.startsWith("P")))
  p.title = paperTitle(Number(p.key.slice(1)));
for (const [i, filename] of [
  [1, second],
  [2, missing],
  [3, otherMissing],
]) {
  const r = records.find((r) => r.key === "F" + String(i).padStart(7, "0"));
  r.path = filename;
  r.filename = path.basename(filename);
}
records.push({
  ...records.find((r) => r.key === "TRANS001"),
  key: "TRANS002",
  parent: "P0000002",
});
await fs.writeFile(path.join(data, "index.json"), JSON.stringify(snapshot));
const sources = [original, translation, second, repaired];
const hashes = () =>
  Promise.all(
    sources.map(async (f) =>
      createHash("sha256")
        .update(await fs.readFile(f))
        .digest("hex"),
    ),
  );
const originalHashes = await hashes();
const { app, page } = await launchSession(data);
page.setDefaultTimeout(6000);
const clipboard = await clipboardSession(data);
const button = (name, scope = page) =>
  scope.getByRole("button", { name, exact: true });
const row = (i) =>
  page
    .locator(".paper-row:not(.attachment-row)")
    .filter({ hasText: paperTitle(i) });
const status = page.locator(".operation-status");
const toggle = button("展开 / 收起文献速览");
const drawer = page.getByRole("dialog", { name: /文献速览/ });
const grid = page.getByRole("treegrid");
async function width(size) {
  await app.evaluate(({ BrowserWindow }, n) => {
    BrowserWindow.getAllWindows()
      .find((w) => !w.webContents.getURL().endsWith("#quick"))
      .setContentSize(n, 750);
  }, size);
  await page.waitForFunction((n) => window.innerWidth === n, size);
}
const focused = (locator) =>
  locator.evaluate((el) => el === document.activeElement);
async function pressTabTo(locator) {
  for (let i = 0; i < 32; i++) {
    if (await focused(locator)) return;
    await page.keyboard.press("Tab");
    assert(
      await drawer.evaluate((el) => el.contains(document.activeElement)),
      "Focus escaped the inspector",
    );
  }
  assert.fail("Attachment action not reachable with Tab");
}
try {
  await width(1251);
  await row(2).click();
  const chooseAttachment = button("查看附件", page.locator(".main-actions"));
  const choosePosition = await chooseAttachment.boundingBox();
  await chooseAttachment.click();
  await page
    .locator(".inspector")
    .getByText("paper.dual.pdf", { exact: true })
    .waitFor();
  await row(0).click();
  const toolbarCopy = button("复制文件", page.locator(".main-actions"));
  assert.match(await toolbarCopy.getAttribute("class"), /\bprimary\b/);
  assert.deepEqual(await toolbarCopy.boundingBox(), choosePosition);
  await row(0).locator(".expand-btn").click();
  await page
    .locator(".attachment-row")
    .filter({ hasText: path.basename(original) })
    .click({ modifiers: ["Control"] });
  await row(1).click({ modifiers: ["Control"] });
  await row(2).click({ modifiers: ["Control"] });
  assert.equal(await page.locator(".paper-row.selected").count(), 4);
  await page.keyboard.press("Control+c");
  await status.filter({ hasText: /已复制\s*2/ }).waitFor();
  await clipboard.expectFiles([original, second]);
  await row(5).click();
  await button("查看详情").click();
  const omitted = page
    .getByRole("listitem")
    .filter({ hasText: path.basename(missing) });
  await omitted.getByText(paperTitle(2), { exact: true }).waitFor();
  await omitted.getByText("文件缺失", { exact: true }).waitFor();
  await app.evaluate(({ dialog }, chosen) => {
    dialog.showOpenDialog = async () => ({
      canceled: false,
      filePaths: [chosen],
    });
  }, repaired);
  await page.getByRole("button", { name: /重新定位/ }).click();
  await page
    .getByText("已重新定位 " + path.basename(missing), { exact: true })
    .waitFor();
  await button("重新复制整批").click();
  await status.filter({ hasText: /已复制\s*3/ }).waitFor();
  await clipboard.expectFiles([original, second, repaired]);
  assert.equal(await row(5).getAttribute("aria-selected"), "true");
  await row(3).click();
  await page.keyboard.press("Control+c");
  await status.filter({ hasText: /已复制\s*0/ }).waitFor();
  await clipboard.expectFiles([original, second, repaired]);
  await row(0).locator(".expand-btn").click();
  await row(0).click();

  // Scroll the selected paper outside the visible viewport; keep its identity
  // and check the exact scroll offset before and after opening the drawer.
  await grid.evaluate((g) => {
    g.scrollTop = 528;
  });
  const scroll = await grid.evaluate((g) => g.scrollTop);
  assert(scroll > 0);
  const initialPref = await page.evaluate(
    async () => (await window.zfe.call("boot")).settings.inspector,
  );
  assert.equal(initialPref, true);
  for (const size of [1250, 1000, 850]) {
    await width(size);
    await toggle.focus();
    await page.keyboard.press("Enter");
    await drawer.waitFor();
    assert(
      (
        (await drawer.getAttribute("aria-label")) ?? (await drawer.innerText())
      ).includes(paperTitle(0)),
    );
    assert(await focused(button("收起速览", drawer)));
    if (size === 850) {
      const card = drawer
        .locator(".attachment-card")
        .filter({ hasText: "paper.dual.pdf" });
      await pressTabTo(card.getByRole("button", { name: /复制/ }));
      await page.keyboard.press("Enter");
      await status.filter({ hasText: /已复制\s*1/ }).waitFor();
      await clipboard.expectFiles([translation]);
    }
    await page.keyboard.press("Escape");
    await drawer.waitFor({ state: "hidden" });
    assert(await focused(toggle));
    assert.equal(await grid.evaluate((g) => g.scrollTop), scroll);
  }
  await width(1251);
  await page
    .locator(".inspector")
    .getByRole("heading", { name: paperTitle(0), exact: true })
    .waitFor();
  assert.equal(await grid.evaluate((g) => g.scrollTop), scroll);
  assert.equal(
    await page.evaluate(
      async () => (await window.zfe.call("boot")).settings.inspector,
    ),
    true,
  );
  await toggle.click();
  await page.locator(".inspector").waitFor({ state: "hidden" });
  await width(850);
  await toggle.click();
  await drawer.waitFor();
  await width(1251);
  await drawer.waitFor({ state: "hidden" });
  assert.equal(await page.locator(".inspector:visible").count(), 0);
  assert.equal(
    await page.evaluate(
      async () => (await window.zfe.call("boot")).settings.inspector,
    ),
    false,
  );
  assert.deepEqual(await hashes(), originalHashes);
  console.log(
    "Passed: individual receipts, relocated original batch, native file list and Copy effect, deduplication, unchanged clipboard and originals; 1251/1250/1000/850 CSS px, keyboard attachment copy and focus/scroll restoration.",
  );
} finally {
  try {
    await clipboard.restore();
  } finally {
    await app.close();
  }
}
