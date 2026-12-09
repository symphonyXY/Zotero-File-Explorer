import assert from "node:assert/strict";

export async function verifyPageRaces(page, url, boot) {
  await page.addInitScript((boot) => {
    if (location.hash === "#quick") return;
    const attempts = [],
      waiting = new Map(),
      listeners = new Set();
    let instance = "old-index",
      removedStar = false;
    const copies = [];
    window.pageProbe = {
      attempts,
      waiting,
      copies,
      replaceIndex: () => {
        instance = "new-index";
        for (const receive of listeners)
          receive({ type: "changed", data: { ...boot.meta, instance } });
      },
    };
    const paper = (text, i) => ({
      instance,
      library: "user:0",
      key: "P" + String(i).padStart(7, "0"),
      title: text + " " + i,
      authors: "",
      year: "",
      doi: "",
      tags: [],
      collections: [],
      attachments: [],
      cards: [],
      primary: "F0000001",
      filename: "test.pdf",
      size: 1,
      type: ".pdf",
      status: "available",
      cardState: "card_none",
      starred: false,
      search: text,
    });
    window.zfe = {
      onEvent: (receive) => {
        listeners.add(receive);
        return () => listeners.delete(receive);
      },
      call: async (command, payload) => {
        if (command === "boot")
          return { ...boot, meta: { ...boot.meta, instance } };
        if (command === "file-action" && payload.action === "copy") {
          copies.push(payload.refs.map((r) => r.key));
          return { count: payload.refs.length, issues: [] };
        }
        if (command === "star") {
          removedStar = true;
          for (const receive of listeners)
            receive({ type: "changed", data: { ...boot.meta, instance } });
          return true;
        }
        if (command === "search-selection" && payload.token === 16)
          return new Promise((resolve) =>
            waiting.set("selection", () =>
              resolve({
                token: 16,
                total: 201,
                rows: Array.from({ length: 201 }, (_, i) => paper("Slow", i)),
              }),
            ),
          );
        if (command !== "search") return;
        const { text, offset, limit, token } = payload;
        if (limit !== 200) throw Error("unexpected_main_page");
        const replaced = instance === "new-index";
        const activeToken =
          {
            Retry: 11,
            Stale: 12,
            New: 13,
            Index: replaced ? 15 : 14,
            Slow: 16,
            Stars: removedStar ? 18 : 17,
          }[text] ?? 10;
        const trimmed = text === "Stars" && removedStar && payload.starred;
        const total = replaced
          ? 1
          : text === "Stars"
            ? trimmed
              ? 1
              : 2
            : text === "New"
              ? 2
              : text
                ? 201
                : 0;
        const rows = Array.from(
          { length: Math.min(limit, total - offset) },
          (_, i) => ({
            ...paper(
              replaced ? "Replacement" : text,
              i + offset + (trimmed ? 1 : 0),
            ),
            starred: text === "Stars",
          }),
        );
        const reply = { rows, total, token: activeToken };
        attempts.push([text, offset, token]);
        if (!offset) return reply;
        if (offset !== 200 || token !== activeToken)
          throw Error("unexpected_continuation");
        if (text === "Stale" || text === "Index")
          return new Promise((resolve) =>
            waiting.set(text, () => resolve(reply)),
          );
        if (
          text === "Retry" &&
          attempts.filter(([word, start]) => word === text && start === offset)
            .length === 1
        )
          throw Error("api_error");
        return reply;
      },
    };
  }, boot);
  await page.goto("about:blank");
  await page.goto(url.split("#")[0]);
  const input = page.locator(".search-box input"),
    table = page.getByRole("treegrid");
  const scrollToEnd = () =>
    table.evaluate((n) => {
      n.scrollTop = n.scrollHeight;
    });
  const search = async (text) => {
    await input.fill(text);
    await page.waitForFunction(
      (text) =>
        document
          .querySelector(".title-cell strong")
          ?.textContent?.startsWith(text + " "),
      text,
    );
  };
  await search("Retry");
  await scrollToEnd();
  await page.locator(".operation-status.error button").click();
  await page.getByText("Retry 200", { exact: true }).waitFor();
  assert.deepEqual(
    await page.evaluate(() =>
      window.pageProbe.attempts
        .filter(([word]) => word === "Retry")
        .map(([, start]) => start),
    ),
    [0, 200, 200],
  );

  await search("Stale");
  await scrollToEnd();
  await page.waitForFunction(() => window.pageProbe.waiting.has("Stale"));
  await search("New");
  const releaseOldPage = (key) =>
    page.evaluate((key) => {
      window.pageProbe.waiting.get(key)();
      return new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve)),
      );
    }, key);
  await releaseOldPage("Stale");
  assert.deepEqual(await page.locator(".title-cell strong").allTextContents(), [
    "New 0",
    "New 1",
  ]);
  assert.equal(
    await page.locator(".workspace-heading p").textContent(),
    "2 篇文献",
  );
  // An action resolving the compact Ctrl+A identity list must yield to a later
  // copy started from a single selected paper on the same query.
  await search("Slow");
  await table.focus();
  await page.keyboard.press("Control+a");
  await page.keyboard.press("Control+c");
  await page.waitForFunction(() => window.pageProbe.waiting.has("selection"));
  await page
    .locator(".paper-row")
    .filter({ hasText: "Slow 1" })
    .first()
    .click();
  await page.keyboard.press("Control+c");
  await page.waitForFunction(() => window.pageProbe.copies.length === 1);
  await releaseOldPage("selection");
  assert.deepEqual(await page.evaluate(() => window.pageProbe.copies), [
    ["P0000001"],
  ]);

  // Reproject the same instance and filter: one selected paper loses its star,
  // the other still matches. Only that surviving identity may be copied.
  await search("Stars");
  const starred = page.getByRole("button", { name: "仅星标", exact: true });
  await starred.click();
  const starA = page.locator(".paper-row").filter({ hasText: "Stars 0" });
  const starB = page.locator(".paper-row").filter({ hasText: "Stars 1" });
  await starA.click();
  await starB.click({ modifiers: ["Control"] });
  await starA.locator(".star-btn").click();
  await starA.waitFor({ state: "detached" });
  await page
    .locator(".table-footer")
    .getByText("已选 1 项", { exact: true })
    .waitFor();
  await page.keyboard.press("Control+c");
  await page.waitForFunction(() => window.pageProbe.copies.length === 2);
  assert.deepEqual(await page.evaluate(() => window.pageProbe.copies[1]), [
    "P0000001",
  ]);
  await starred.click();
  await search("Index");
  await scrollToEnd();
  await page.waitForFunction(() => window.pageProbe.waiting.has("Index"));
  await page.evaluate(() => window.pageProbe.replaceIndex());
  await page.getByText("Replacement 0", { exact: true }).waitFor();
  await releaseOldPage("Index");
  assert.deepEqual(await page.locator(".title-cell strong").allTextContents(), [
    "Replacement 0",
  ]);
}
