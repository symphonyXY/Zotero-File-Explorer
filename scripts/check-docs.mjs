// 校验版本库中的本地 Markdown 链接；不探测外链，不读取忽略的用户数据。
import fs from "node:fs/promises";
import path from "node:path";
import { execFileSync } from "node:child_process";
const root = path.resolve(import.meta.dirname, "..");
const files = [
  ...new Set(
    execFileSync(
      "git",
      ["ls-files", "--cached", "--others", "--exclude-standard", "--", "*.md"],
      { cwd: root, encoding: "utf8" },
    )
      .trim()
      .split(/\r?\n/)
      .filter(Boolean),
  ),
];
let links = 0,
  checked = 0;
const errors = [];
for (const relative of files) {
  let text;
  try {
    text = await fs.readFile(path.join(root, relative), "utf8");
  } catch {
    continue;
  }
  checked++;
  text = text.replace(/```[\s\S]*?```|~~~[\s\S]*?~~~/g, "");
  for (const m of text.matchAll(
    /!?\[[^\]]*\]\((<[^>]+>|[^\s)]+)(?:\s+"[^"]*")?\)/g,
  )) {
    const target = m[1].replace(/^<|>$/g, "");
    if (/^(https?:|mailto:|data:|codex:)/.test(target)) continue;
    links++;
    const [filename, anchor] = target.split("#");
    let absolute;
    try {
      absolute = filename
        ? path.resolve(
            path.dirname(path.join(root, relative)),
            decodeURIComponent(filename),
          )
        : path.join(root, relative);
      await fs.access(absolute);
      if (anchor && absolute.endsWith(".md")) {
        const destination = await fs.readFile(absolute, "utf8");
        const headings = [...destination.matchAll(/^#{1,6}\s+(.+)$/gm)].map(
          (h) =>
            h[1]
              .toLowerCase()
              .replace(/[`*_]/g, "")
              .replace(/[^\p{L}\p{N}\s_-]/gu, "")
              .trim()
              .replace(/\s/g, "-"),
        );
        if (!headings.includes(decodeURIComponent(anchor)))
          errors.push(`${relative}: missing anchor ${target}`);
      }
    } catch {
      errors.push(`${relative}: missing ${target}`);
    }
  }
}
console.log(
  JSON.stringify({ files: checked, localLinks: links, errors }, null, 2),
);
if (errors.length) process.exitCode = 1;
