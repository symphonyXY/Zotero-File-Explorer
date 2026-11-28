// 只读目录探测及文件校验；不打开 Zotero 数据库，不扫描附件库。
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";
import type { RecordItem } from "../shared/models";
export function localFilePath(raw: string) {
  const u = new URL(raw);
  if (u.protocol !== "file:" || u.search || u.hash)
    throw Error("invalid_file_url");
  const result = fileURLToPath(u);
  if (result.includes("\0") || !path.isAbsolute(result))
    throw Error("invalid_file_url");
  return result;
}
export async function fileStatus(raw: string) {
  if (!raw || raw.includes("\0") || !path.isAbsolute(raw))
    return { status: "not_downloaded", size: 0 };
  try {
    const s = await fs.stat(raw);
    if (!s.isFile()) return { status: "missing", size: 0 };
    const f = await fs.open(raw, "r");
    await f.close();
    return { status: "available", size: s.size };
  } catch (e: any) {
    return {
      status:
        e.code === "EACCES" || e.code === "EPERM" ? "permission" : "missing",
      size: 0,
    };
  }
}
export async function validPaths(paths: string[]) {
  const result: string[] = [],
    seen = new Set<string>();
  for (const raw of paths) {
    if (!raw || raw.includes("\0") || !path.isAbsolute(raw)) continue;
    try {
      const real = await fs.realpath(raw),
        norm = process.platform === "win32" ? real.toLowerCase() : real;
      if (!seen.has(norm) && (await fileStatus(real)).status === "available") {
        seen.add(norm);
        result.push(real);
      }
    } catch {
      /* 缺失路径不能传给 Shell。 */
    }
  }
  return result;
}
export async function detectDirectories() {
  const found: string[] = [];
  let base = "";
  const roots = [
    path.join(process.env.APPDATA || os.homedir(), "Zotero", "Zotero"),
    path.join(os.homedir(), ".zotero", "zotero"),
  ];
  for (const root of roots) {
    try {
      const ini = await fs.readFile(path.join(root, "profiles.ini"), "utf8");
      for (const section of ini.split(/\r?\n\[/)) {
        const p = section.match(/^Path=(.+)$/m)?.[1]?.trim();
        if (!p) continue;
        const relative = section.match(/^IsRelative=(\d)$/m)?.[1] !== "0";
        const prefs = await fs.readFile(
          path.join(relative ? path.resolve(root, p) : p, "prefs.js"),
          "utf8",
        );
        for (const key of ["dataDir", "baseAttachmentPath"]) {
          const m = prefs.match(
            new RegExp(
              'user_pref\\("extensions\\.zotero\\.' +
                key +
                '",\\s*("(?:\\\\.|[^"\\\\])*")\\);',
            ),
          );
          if (m) {
            const value = JSON.parse(m[1]);
            if (key === "dataDir" && (await fs.stat(value)).isDirectory())
              found.push(value);
            else if (key === "baseAttachmentPath") base = value;
          }
        }
      }
    } catch {
      /* 缺失 profile 不影响默认目录。 */
    }
  }
  const conventional = path.join(os.homedir(), "Zotero");
  try {
    if ((await fs.stat(conventional)).isDirectory()) found.push(conventional);
  } catch {}
  return { directories: [...new Set(found)], base };
}
export async function fallbackPath(r: RecordItem, data: string, base: string) {
  const raw = r.path;
  if (raw.startsWith("storage:")) {
    const rel = raw.slice(8);
    return data && rel && rel !== "." && rel !== ".." && !/[\\/:]/.test(rel)
      ? path.join(data, "storage", r.key, rel)
      : "";
  }
  if (raw.startsWith("attachments:")) {
    if (!base) return "";
    const rel = raw.slice(12);
    if (path.isAbsolute(rel) || path.win32.isAbsolute(rel)) return "";
    const root = path.resolve(base),
      candidate = path.resolve(root, rel),
      within = path.relative(root, candidate);
    return within && !within.startsWith("..") && !path.isAbsolute(within)
      ? candidate
      : "";
  }
  if (raw && path.isAbsolute(raw)) return raw;
  if (
    data &&
    ["imported_file", "imported_url"].includes(r.linkMode) &&
    r.filename &&
    !/[\\/:]/.test(r.filename) &&
    ![".", ".."].includes(r.filename)
  ) {
    const candidate = path.join(data, "storage", r.key, r.filename);
    if ((await fileStatus(candidate)).status === "available") return candidate;
  }
  return "";
}
export async function readBounded(filename: string, limit: number) {
  const f = await fs.open(filename, "r");
  try {
    const buffer = Buffer.alloc(limit + 1);
    const { bytesRead } = await f.read(buffer, 0, limit + 1, 0);
    if (bytesRead > limit) throw Error("preview_too_large");
    return buffer.subarray(0, bytesRead);
  } finally {
    await f.close();
  }
}
