// 合成 500/5000/20000 篇：分别报告索引投影、查询和内存；不冒充显示 FPS。
import { build } from "esbuild";
import { createRequire } from "node:module";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
const output = path.resolve("out/qa");
await fs.mkdir(output, { recursive: true });
await build({
  stdin: {
    contents:
      "export {seed} from './tests/electron/fixtures'; export {Store} from './src/main/store'; export {project} from './src/main/library-index'; export {searchPapers} from './src/shared/search'; export {emptySearch} from './src/shared/models';",
    resolveDir: process.cwd(),
  },
  outfile: path.join(output, "benchmark.cjs"),
  bundle: true,
  platform: "node",
  format: "cjs",
});
const { seed, Store, project, searchPapers, emptySearch } = createRequire(
  import.meta.url,
)(path.join(output, "benchmark.cjs"));
const results = [];
for (const count of [500, 5000, 20000]) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "zfe-benchmark-"));
  await seed(dir, count);
  const store = new Store(dir);
  await store.load();
  let start = performance.now();
  const papers = await project(store),
    population = performance.now() - start;
  const timings = [];
  for (let i = 0; i < 25; i++) {
    start = performance.now();
    searchPapers(papers, {
      ...emptySearch,
      text: i % 2 ? "learning" : '"Attention Is All You Need"',
      limit: 20000,
    });
    timings.push(performance.now() - start);
  }
  timings.sort((a, b) => a - b);
  results.push({
    papers: count,
    projectionMs: +population.toFixed(2),
    queryMedianMs: +timings[12].toFixed(2),
    queryP95Ms: +timings[23].toFixed(2),
    heapMb: +(process.memoryUsage().heapUsed / 1024 / 1024).toFixed(1),
    paintDuration: "not measured",
    eventLoopLatency: "not measured",
    displayFps: "not measured",
  });
  if (
    path.dirname(dir) === os.tmpdir() &&
    path.basename(dir).startsWith("zfe-benchmark-")
  )
    await fs.rm(dir, { recursive: true, force: true });
}
await fs.writeFile(
  path.join(output, "performance.json"),
  JSON.stringify({ date: new Date().toISOString(), results }, null, 2),
);
console.log(JSON.stringify(results, null, 2));
