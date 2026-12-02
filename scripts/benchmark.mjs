// Reproducible Windows measurements on synthetic files and isolated app profiles.
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { build } from "esbuild";
import { createRequire } from "node:module";
import { seedSession } from "../tests/electron/workspace-session.mjs";
import { benchmarkWindow } from "../tests/electron/benchmark-window.mjs";

const output = path.resolve("out/qa");
await fs.mkdir(output, { recursive: true });
await build({
  stdin: {
    contents:
      "export {Store} from './src/main/store'; export {project} from './src/main/library-index'; export {SearchPages} from './src/main/search-pages'; export {emptySearch} from './src/shared/models';",
    resolveDir: process.cwd(),
  },
  outfile: path.join(output, "benchmark.cjs"),
  bundle: true,
  platform: "node",
  format: "cjs",
});
const { Store, project, SearchPages, emptySearch } = createRequire(
  import.meta.url,
)(path.join(output, "benchmark.cjs"));
const baseline = process.env.ZFE_BENCHMARK_BASELINE;
const round = (n) => Math.round(n * 100) / 100;
const results = [];
for (const count of [500, 5000, 20000, 20001]) {
  const { data } = await seedSession("benchmark-session-", count);
  const store = new Store(data);
  await store.load();
  const start = performance.now();
  const papers = await project(store);
  const projectionMs = round(performance.now() - start);
  const query = new SearchPages();
  const times = [];
  for (let i = 0; i < 25; i++) {
    const begin = performance.now();
    const page = query.page("main", papers, {
      ...emptySearch,
      text: i % 2 ? "learning" : '"Attention Is All You Need"',
      limit: 200,
    });
    times.push(performance.now() - begin);
    assert(page.total > 0 && page.rows.length <= 200);
  }
  times.sort((a, b) => a - b);
  const result = {
    papers: count,
    projectionMs,
    queryMedianMs: round(times[12]),
    queryP95Ms: round(times[23]),
    heapMb: round(process.memoryUsage().heapUsed / 1024 / 1024),
  };
  if (baseline)
    result.before = await benchmarkWindow(
      data,
      count,
      path.resolve(baseline),
      false,
    );
  result.after = await benchmarkWindow(data, count, ".", true);
  if (count === 500) {
    // Separate equal-size sample. All new paths are real synthetic PDF files.
    const uniques = store.snapshot.records["user:0"].filter((r) =>
      r.key.startsWith("F"),
    );
    const bytes = await fs.readFile(uniques[0].path);
    for (let i = 0; i < uniques.length; i += 32) {
      await Promise.all(
        uniques.slice(i, i + 32).map(async (r) => {
          r.path = path.join(data, "synthetic-files", r.key + ".pdf");
          await fs.writeFile(r.path, bytes, { flag: "wx" });
        }),
      );
    }
    const diskStart = performance.now();
    const distinct = await project(store);
    assert.equal(
      distinct.filter((p) => p.status === "available").length,
      count,
    );
    result.distinctOriginalPaths = {
      count,
      projectionMs: round(performance.now() - diskStart),
    };
  }
  console.log(JSON.stringify(result));
  results.push(result);
}
const { version: electronVersion } = createRequire(import.meta.url)(
  "electron/package.json",
);
const report = {
  date: new Date().toISOString(),
  machine: {
    os: os.type(),
    release: os.release(),
    arch: os.arch(),
    cpu: os.cpus()[0].model,
    logicalProcessors: os.cpus().length,
    ramGiB: round(os.totalmem() / 1024 ** 3),
    node: process.version,
    electron: electronVersion,
  },
  protocol: {
    projection:
      "In-memory snapshot to paper index including original file stat/open/close, milliseconds. Shared three paths except where labeled. Filesystem cache not flushed.",
    query:
      "25 fresh worker search orders, alternating learning and quoted Attention Is All You Need, first 200 papers. Median/P95 by nearest rank.",
    payload:
      "Real worker responses to the all-matching query synthetic in the main/quick panes. Report payload encoded as UTF-8 JSON or V8 serialization; transport framing/wire bytes not measured.",
    input:
      "Foreground main renderer, reduced motion, six alternating full-title text input events. Includes debounce. Measured DOM replacement then a second requestAnimationFrame callback (frame opportunity).",
    paint:
      "Sum of Chromium renderer-main-thread Paint event durations between input and the following frame opportunity per sample. GPU presentation not measured.",
    eventLoop:
      "Lateness beyond an 8 ms renderer timer during the six input samples; OS scheduling/timer precision included.",
    baseline: baseline
      ? "Stage 2 application, same machine and exact same seeded directory, before paged browsing."
      : "Paired baseline not rerun; set ZFE_BENCHMARK_BASELINE to an existing pre-pagination application directory to repeat the same-profile comparison.",
  },
  results,
};
await fs.writeFile(
  path.join(output, "performance.json"),
  JSON.stringify(report, null, 2),
);
