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
  "workspace-table.png",
  "settings-dark.png",
  "studio.png",
  "showcase.cjs",
  "screenshots.json",
  "showcase-sessions.json",
];
const targets = known.map((n) => "out/qa/" + n);
// NSIS 宽版模板由 installer:assets 生成，只清理这两个确切的文件。
targets.push(
  "out/installer-ui/modern.exe",
  "out/installer-ui/modern_headerbmpr.exe",
);
// Fixture creators register only directories they obtained from mkdtemp.
// A similarly named directory on its own never authorizes its removal.
for (const name of await fs.readdir("out/qa").catch((e) => {
  if (e.code === "ENOENT") return [];
  throw e;
})) {
  const match =
    /^((?:draft|workspace|benchmark)-session-[A-Za-z0-9]{6})\.session\.json$/.exec(
      name,
    );
  if (!match) continue;
  const entry = JSON.parse(await fs.readFile("out/qa/" + name, "utf8"));
  if (entry.directory !== match[1])
    throw Error("Invalid QA session registry: " + name);
  targets.push("out/qa/" + match[1], "out/qa/" + name);
}
// Only folders recorded by the screenshot runner are eligible. Unknown QA
// folders remain untouched; safe-clean validates all ancestors and file links.
try {
  const sessions = JSON.parse(
    await fs.readFile("out/qa/showcase-sessions.json", "utf8"),
  );
  if (
    !Array.isArray(sessions) ||
    !sessions.every(
      (p) =>
        typeof p === "string" &&
        /^out\/qa\/showcase-data-[A-Za-z0-9]{6}$/.test(p),
    )
  )
    throw Error("Invalid showcase cleanup registry");
  targets.push(...new Set(sessions));
} catch (e) {
  if (e.code !== "ENOENT") throw e;
}
await cleanup(targets, "Verified smoke/benchmark/showcase temporary outputs", {
  apply: process.argv.includes("--apply"),
  label: "maintenance",
});
try {
  const remaining = (await fs.readdir("out/qa")).filter(
    (name) => !targets.includes("out/qa/" + name),
  );
  if (remaining.length)
    console.log("Retained unknown QA entries: " + remaining.join(", "));
} catch {}
