// Use the production Electron table, native file clipboard and an isolated 20,001-paper index.
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import {
  launchSession,
  seedSession,
} from "../tests/electron/workspace-session.mjs";
import { clipboardSession } from "../tests/electron/clipboard-session.mjs";

const count = 20001;
const { data, snapshot, original } = await seedSession(
  "workspace-session-",
  count,
);
const paperKey = (n) => "P" + String(n).padStart(7, "0");
const fileKey = (n) => "F" + String(n).padStart(7, "0");
const title = (n) => "Paging " + String(n).padStart(5, "0");
const personal = "user:0",
  group = "group:42";
const records = snapshot.records[personal];
const lookup = new Map(records.map((r) => [r.key, r]));
const files = await Promise.all(
  [
    "A 页尾.pdf",
    "B 下一页.pdf",
    "X 补充 1.pdf",
    "Y 补充 2.pdf",
    "最后一篇.pdf",
  ].map(async (name) => {
    const filename = path.join(path.dirname(original), name);
    await fs.copyFile(original, filename);
    return filename;
  }),
);
for (let i = 0; i < count; i++) lookup.get(paperKey(i)).title = title(i);
lookup.get(fileKey(199)).path = files[1];
lookup.get(fileKey(count - 1)).path = files[4];
// The group paper and personal paper tie on title AND item key, across the page boundary.
const groupPaper = { ...lookup.get(paperKey(199)) };
snapshot.records[personal] = records.filter(
  (r) => ![paperKey(200), fileKey(200)].includes(r.key),
);
snapshot.libraries.push({
  id: group,
  prefix: "groups/42",
  name: "QA group",
  version: 1,
});
snapshot.records[group] = [
  groupPaper,
  ...[0, 2, 3].map((index) => ({
    ...lookup.get(fileKey(199)),
    key: fileKey(199 + index),
    parent: groupPaper.key,
    path: files[index],
    filename: path.basename(files[index]),
  })),
];
await fs.writeFile(path.join(data, "index.json"), JSON.stringify(snapshot));

const { app, page } = await launchSession(data);
const clipboard = await clipboardSession(data);
const row = (i, library = personal) =>
  page.locator(
    `[data-row-id='${JSON.stringify([snapshot.instance, library, paperKey(i)])}']`,
  );
const grid = page.getByRole("treegrid");
const footer = page.locator(".table-footer");
const status = page.locator(".operation-status");
const expanded = row(199, group);
try {
  await row(0).waitFor();
  const rowHeight = 62;
  const height = () =>
    page.locator(".virtual-space").evaluate((el) => el.offsetHeight);
  assert.equal(await height(), 200 * rowHeight);
  await grid.evaluate((el) => {
    el.scrollTop = el.scrollHeight;
  });
  await expanded.waitFor();
  await expanded.locator(".expand-btn").click();
  await page.waitForFunction(
    () => document.querySelectorAll(".attachment-row").length === 3,
  );
  await row(199).waitFor();
  assert((await height()) < count * rowHeight);
  await expanded.click();
  await row(199).click({ modifiers: ["Control"] });
  await footer.getByText("已选 2 项").waitFor();
  await page.keyboard.press("Control+c");
  await status.filter({ hasText: /已复制\s*2/ }).waitFor();
  await clipboard.expectFiles([files[0], files[1]]);

  await row(198).click();
  await row(199).click({ modifiers: ["Shift"] });
  await footer.getByText("已选 6 项").waitFor();
  await page.keyboard.press("Control+c");
  await status.filter({ hasText: /已复制\s*5/ }).waitFor();
  await clipboard.expectFiles([original, ...files.slice(0, 4)]);

  await grid.focus();
  await page.keyboard.press("Control+a");
  await page.keyboard.press("Control+c");
  await footer.getByText("已选 20004 项").waitFor();
  await status.filter({ hasText: /已复制\s*6/ }).waitFor();
  await clipboard.expectFiles([original, ...files]);

  // Repeated normal scroll events advance through all 101 paper pages.
  await page.waitForFunction(
    (target) => {
      const grid = document.querySelector(".table-scroll");
      grid.scrollTop = grid.scrollHeight;
      return [...document.querySelectorAll(".title-cell strong")].some(
        (el) => el.textContent === target,
      );
    },
    title(count - 1),
    { polling: 40, timeout: 90000 },
  );
  assert.equal(await height(), (count + 3) * rowHeight);
  assert.equal(await row(count - 1).getAttribute("aria-selected"), "true");
  console.log(
    "Passed: 20,001st paper reached by scrolling; same-key, same-title papers in different libraries; three page-boundary attachments; Ctrl, Shift, immediate Ctrl+A/Ctrl+C with unloaded matches; exact CF_HDROP paths and Copy effect.",
  );
} catch (error) {
  console.error(
    "Fixture window:",
    await status.allTextContents(),
    await footer.textContent(),
  );
  console.error(
    "Selected rendered rows:",
    await page
      .locator(".paper-row.selected .title-cell strong")
      .allTextContents(),
  );
  throw error;
} finally {
  try {
    await clipboard.restore();
  } finally {
    await app.close();
  }
}
