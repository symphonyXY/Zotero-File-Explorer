// 默认只预览明确由 smoke/benchmark 生成的 QA 文件，未知名称一律保留。
import fs from "node:fs/promises";
import { cleanup } from "./safe-clean.mjs";
const known = [
  "installer-preview-zh.exe",
  "installer-preview-en.exe",
  "benchmark.cjs",
  "fixtures.cjs",
  "performance.json",
  "smoke.json",
  "smoke-packaged.json",
  "workspace-light.png",
  "settings-dark.png",
  "studio.png",
];
const targets = known.map((n) => "out/qa/" + n);
await cleanup(targets, "Verified smoke/benchmark temporary outputs", {
  apply: process.argv.includes("--apply"),
  label: "maintenance",
});
try {
  const remaining = (await fs.readdir("out/qa")).filter(
    (name) => !known.includes(name),
  );
  if (remaining.length)
    console.log("Retained unknown QA entries: " + remaining.join(", "));
} catch {}
