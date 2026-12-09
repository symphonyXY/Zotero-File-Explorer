import assert from "node:assert/strict";
import { once } from "node:events";
import { launchSession } from "./workspace-session.mjs";

// Observation is confined to this isolated test process. Keep the latest real
// response without serializing it while the input latency timer is running.
async function observeWorker(app) {
  await app.evaluate(() => {
    const { Worker } = process.getBuiltinModule("node:worker_threads");
    const send = Worker.prototype.postMessage;
    const emit = Worker.prototype.emit;
    const queries = new Map();
    Worker.prototype.postMessage = function (message, ...args) {
      if (message.command === "search")
        queries.set(message.id, message.payload);
      return send.call(this, message, ...args);
    };
    Worker.prototype.emit = function (name, message, ...args) {
      if (name === "message" && queries.has(message?.id)) {
        if (message.ok)
          globalThis.lastSearchReply = {
            query: queries.get(message.id),
            result: message.value,
          };
        queries.delete(message.id);
      }
      return emit.call(this, name, message, ...args);
    };
  });
}
async function payload(app, expected) {
  return app.evaluate((_, term) => {
    const { query, result } = globalThis.lastSearchReply ?? {};
    if ((query?.request ?? query)?.text !== term)
      throw Error("Different query in worker reply");
    return {
      rows: result.rows.length,
      total: result.total,
      jsonUtf8Bytes: Buffer.byteLength(JSON.stringify(result)),
      v8SerializedBytes: process.getBuiltinModule("node:v8").serialize(result)
        .byteLength,
    };
  }, expected);
}
async function sampleInput(page, query, titleStart, id) {
  await page.evaluate(
    ({ titleStart, id }) => {
      globalThis.benchmarkInput = new Promise((resolve) => {
        document.addEventListener(
          "input",
          () => {
            const start = performance.now(),
              delays = [];
            performance.mark("zfe-start-" + id);
            let tick = start;
            const timer = setInterval(() => {
              const now = performance.now();
              delays.push(Math.max(0, now - tick - 8));
              tick = now;
            }, 8);
            const observer = new MutationObserver(() => {
              if (
                !document
                  .querySelector(".paper-row .title-cell strong")
                  ?.textContent.startsWith(titleStart)
              )
                return;
              observer.disconnect();
              const domMs = performance.now() - start;
              requestAnimationFrame(() =>
                requestAnimationFrame(() => {
                  performance.mark("zfe-end-" + id);
                  clearInterval(timer);
                  resolve({
                    domMs,
                    frameOpportunityMs: performance.now() - start,
                    delays,
                  });
                }),
              );
            });
            observer.observe(document.querySelector(".table-shell"), {
              childList: true,
              subtree: true,
              characterData: true,
            });
          },
          { once: true, capture: true },
        );
      });
    },
    { titleStart, id },
  );
  await page.locator(".search-box input").fill(query);
  return page.evaluate(() =>
    Promise.race([
      globalThis.benchmarkInput,
      new Promise((_, reject) =>
        setTimeout(() => reject(Error("First result did not render")), 15000),
      ),
    ]),
  );
}
const round = (n) => Math.round(n * 100) / 100;
function stats(values) {
  const sorted = [...values].sort((a, b) => a - b);
  return {
    samples: values.length,
    medianMs: round(sorted[Math.ceil(sorted.length * 0.5) - 1]),
    p95Ms: round(sorted[Math.ceil(sorted.length * 0.95) - 1]),
    maxMs: round(sorted.at(-1)),
  };
}
export async function benchmarkWindow(data, count, application, paged) {
  const { app, page } = await launchSession(data, application);
  try {
    await app.evaluate(({ BrowserWindow }) => {
      for (const w of BrowserWindow.getAllWindows())
        w.webContents.setBackgroundThrottling(false);
    });
    await page.locator(".paper-row").first().waitFor();
    await observeWorker(app);
    const cdp = await page.context().newCDPSession(page);
    const records = [];
    cdp.on("Tracing.dataCollected", ({ value }) => {
      for (const e of value)
        if (e.name === "Paint" || e.name.startsWith("zfe-")) records.push(e);
    });
    await cdp.send("Tracing.start", {
      categories: "devtools.timeline,blink.user_timing",
      transferMode: "ReportEvents",
    });
    const samples = [];
    for (let i = 0; i < 6; i++) {
      const title =
        i % 2 ? "Deep Residual Learning" : "Attention Is All You Need";
      samples.push(await sampleInput(page, '"' + title + '"', title, i));
    }
    const complete = once(cdp, "Tracing.tracingComplete");
    await cdp.send("Tracing.end");
    await complete;
    await cdp.detach();
    const paints = [];
    for (let i = 0; i < samples.length; i++) {
      const a = records.find((e) => e.name === "zfe-start-" + i),
        b = records.find((e) => e.name === "zfe-end-" + i);
      if (!a || !b) continue;
      const paint = records.filter(
        (e) =>
          e.name === "Paint" &&
          e.ph === "X" &&
          e.pid === a.pid &&
          e.tid === a.tid &&
          e.ts >= a.ts &&
          e.ts <= b.ts,
      );
      if (paint.length)
        paints.push(paint.reduce((n, e) => n + e.dur, 0) / 1000);
    }
    // This query matches every DOI. Read the payload from the actual worker
    // response to the renderer; UTF-8 and V8 sizes exclude IPC wire framing.
    await page.locator(".search-box input").fill("synthetic");
    await page.waitForFunction(() =>
      document
        .querySelector(".paper-row .title-cell strong")
        ?.textContent.startsWith("A Survey"),
    );
    const main = await payload(app, "synthetic");
    assert.equal(main.total, count);
    assert.equal(main.rows, Math.min(count, paged ? 200 : 20000));
    await page.evaluate(() => window.zfe.call("quick"));
    const quick = app.windows().find((w) => w.url().endsWith("#quick"));
    await quick.locator(".quick-search input").fill("synthetic");
    await quick.waitForFunction(() =>
      document
        .querySelector(".quick-row strong")
        ?.textContent.startsWith("A Survey"),
    );
    // On the old version the same all-results title could still be on screen.
    // An intermediate unique query makes the following full reply unambiguous.
    await quick.locator(".quick-search input").fill('"Deep Residual Learning"');
    await quick.waitForFunction(() =>
      document
        .querySelector(".quick-row strong")
        ?.textContent.startsWith("Deep Residual Learning"),
    );
    await quick.locator(".quick-search input").fill("synthetic");
    await quick.waitForFunction(() =>
      document
        .querySelector(".quick-row strong")
        ?.textContent.startsWith("A Survey"),
    );
    const shortcut = await payload(app, "synthetic");
    assert.equal(shortcut.total, count);
    assert.equal(shortcut.rows, Math.min(count, paged ? 100 : 20000));
    let boundary;
    if (paged && count === 20001) {
      boundary = await page.evaluate(async () => {
        const order = await window.zfe.call("search", {
          text: "synthetic",
          offset: 0,
          limit: 200,
        });
        const identities = new Set(),
          sizes = [];
        let current = order,
          last;
        while (current.rows.length) {
          sizes.push(current.rows.length);
          for (const { instance, library, key } of current.rows) {
            last = JSON.stringify([instance, library, key]);
            if (identities.has(last))
              throw Error("Duplicate paper across pages");
            identities.add(last);
          }
          if (identities.size >= order.total) break;
          current = await window.zfe.call("search", {
            token: order.token,
            offset: identities.size,
            limit: 200,
          });
        }
        return {
          pages: sizes.length,
          papers: identities.size,
          lastPageSize: sizes.at(-1),
          last,
        };
      });
      assert.equal(boundary.papers, count);
      assert.equal(boundary.pages, 101);
      assert.equal(boundary.lastPageSize, 1);
    }
    return {
      main,
      quick: shortcut,
      boundary,
      inputToFirstResultDom: stats(samples.map((s) => s.domMs)),
      inputToFollowingFrameOpportunity: stats(
        samples.map((s) => s.frameOpportunityMs),
      ),
      rendererPaintCpu: paints.length
        ? stats(paints)
        : "not measured (no correlated Chromium Paint event)",
      rendererEventLoopLateness: stats(samples.flatMap((s) => s.delays)),
      displayFps: "not measured (physical display scanout not instrumented)",
    };
  } finally {
    await app.close();
  }
}
