// 检查当前待提交文件；只报告路径和规则，不打印可能含密钥的正文。
import fs from "node:fs/promises";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";

export function inspectEntry(name, data) {
  const issues = [];
  const basename = path.posix.basename(name);
  // 临时脚本和图片有各自分区，配置入口仍可留在根目录。
  if (
    name === basename &&
    (/\.(png|jpe?g|webp|bmp|ico|svg|gif|ps1|bat|cmd|py)$/i.test(name) ||
      (/\.(?:[cm]?[jt]s|tsx|jsx)$/i.test(name) &&
        !/\.config\.[cm]?[jt]s$/i.test(name)))
  )
    issues.push("place scripts, tests and images in their project directories");
  if (/(?:\.(?:bak|old|orig)|~)$|[_-](?:old|bak)\.[^.]+$/i.test(basename))
    issues.push("local backup copy");
  if (
    /(^|\/)(node_modules|out|release|coverage|\.venv|__pycache__|\.cache|data)\//i.test(
      name,
    ) ||
    /\.(exe|msi|sqlite3?|db)(-(wal|shm))?$/i.test(name) ||
    /\.(py[co]|log|dmp|pfx|p12|pem|key)$/i.test(name) ||
    (basename.startsWith(".env") && basename !== ".env.example")
  )
    issues.push("local data, credentials or generated output");
  if (data.length > 10 * 1024 * 1024)
    issues.push("file exceeds 10 MiB; review before publication");
  if (!data.includes(0)) {
    const text = data.toString("utf8");
    if (
      /[A-Za-z]:[\\/]+(?:Users|Documents and Settings)[\\/]+(?!Public\b|Default\b|<|\$|%)[^\\/\s\x22'<>]+/i.test(
        text,
      ) ||
      /\/(?:Users|home)\/(?!<|\$|%)[^/\s\x22'<>]+/.test(text)
    )
      issues.push("personal absolute home path");
    if (
      /-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----|\bgh[pousr]_[A-Za-z0-9]{30,}\b|\bgithub_pat_[A-Za-z0-9_]{30,}\b|\bsk-(?:proj-|svcacct-)?[A-Za-z0-9_-]{24,}\b/.test(
        text,
      )
    )
      issues.push("possible private key or access token");
  }
  return issues;
}

export async function checkRepository(root) {
  const git = (args) =>
    execFileSync("git", args, {
      cwd: root,
      encoding: "utf8",
      maxBuffer: 16 * 1024 * 1024,
    })
      .split("\0")
      .filter(Boolean);
  const candidates = [
    ...new Set(
      git(["ls-files", "--cached", "--others", "--exclude-standard", "-z"]),
    ),
  ];
  const ignored = new Set(git(["ls-files", "-ci", "--exclude-standard", "-z"]));
  const findings = [];
  let files = 0;
  for (const name of candidates) {
    const absolute = path.resolve(root, name);
    if (!absolute.startsWith(root + path.sep))
      throw Error("File outside repository: " + name);
    let stat;
    try {
      stat = await fs.lstat(absolute);
    } catch (error) {
      if (error.code === "ENOENT") continue;
      throw error;
    }
    files++;
    if (stat.isSymbolicLink() || !stat.isFile() || stat.nlink !== 1) {
      findings.push({
        path: name,
        issues: ["linked or non-regular file requires review"],
      });
      continue;
    }
    const issues = inspectEntry(name, await fs.readFile(absolute));
    if (ignored.has(name)) issues.push("tracked file matches .gitignore");
    if (issues.length) findings.push({ path: name, issues });
  }
  return {
    scope:
      "current tracked and non-ignored untracked files; Git history excluded",
    files,
    findings,
  };
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
) {
  const result = await checkRepository(path.resolve(import.meta.dirname, ".."));
  console.log(JSON.stringify(result, null, 2));
  if (result.findings.length) process.exitCode = 1;
}
