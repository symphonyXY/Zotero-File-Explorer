// 只读目录探测与严格文件安全校验：拦截 UNC 网络共享路径、软链接越权及非常规文件。
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";
import type { RecordItem } from "../shared/models";
import { supported } from "../shared/classification";

/** 判断路径是否为 Windows UNC 网络共享或设备路径（防范出站 SMB 凭据泄露）。 */
export function isUncOrDevicePath(raw: string): boolean {
  if (!raw) return false;
  return /^(?:\\\\|\/\/)/.test(raw) || /^\\\\[?.]\\/.test(raw);
}

/** 将 Zotero 返回的 file:// URL 还原为本机绝对路径，拒绝远端主机、查询串与空字节。 */
export function localFilePath(raw: string) {
  const u = new URL(raw);
  if (u.protocol !== "file:" || u.search || u.hash)
    throw Error("invalid_file_url");
  // 禁止指向局域网/远端主机的 file://host/share URL（避免生成 \\host\share UNC 路径）。
  if (u.hostname && u.hostname.toLowerCase() !== "localhost")
    throw Error("invalid_file_url");
  const result = fileURLToPath(u);
  if (
    result.includes("\0") ||
    !path.isAbsolute(result) ||
    isUncOrDevicePath(result)
  )
    throw Error("invalid_file_url");
  return result;
}

/** 核查单个本机文件的可读状态与字节大小，绝不触碰网络共享或目录。 */
export async function fileStatus(raw: string) {
  if (
    !raw ||
    raw.includes("\0") ||
    !path.isAbsolute(raw) ||
    isUncOrDevicePath(raw)
  )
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

/** 过滤并去重可用本机真实路径；可选要求真实解析后的扩展名也在白名单文档类型内。 */
export async function validPaths(
  paths: string[],
  options: { requireSupported?: boolean } = {},
) {
  const result: string[] = [],
    seen = new Set<string>();
  for (const raw of paths) {
    if (
      !raw ||
      raw.includes("\0") ||
      !path.isAbsolute(raw) ||
      isUncOrDevicePath(raw)
    )
      continue;
    try {
      const real = await fs.realpath(raw);
      if (isUncOrDevicePath(real)) continue;
      if (options.requireSupported && !supported(real)) continue;
      const norm = process.platform === "win32" ? real.toLowerCase() : real;
      if (!seen.has(norm) && (await fileStatus(real)).status === "available") {
        seen.add(norm);
        result.push(real);
      }
    } catch {
      /* 缺失或不可访问路径绝不传给系统 Shell。 */
    }
  }
  return result;
}

/** 只读扫描 Zotero profiles.ini 与 prefs.js，单个配置受损不影响其余配置探测。 */
export async function detectDirectories() {
  const found: string[] = [];
  let base = "";
  const roots = [
    path.join(process.env.APPDATA || os.homedir(), "Zotero", "Zotero"),
    path.join(os.homedir(), ".zotero", "zotero"),
  ];
  for (const root of roots) {
    let ini = "";
    try {
      ini = await fs.readFile(path.join(root, "profiles.ini"), "utf8");
    } catch {
      continue;
    }
    for (const section of ini.split(/\r?\n\[/)) {
      const p = section.match(/^Path=(.+)$/m)?.[1]?.trim();
      if (!p) continue;
      const relative = section.match(/^IsRelative=(\d)$/m)?.[1] !== "0";
      const profileDir = relative ? path.resolve(root, p) : p;
      if (isUncOrDevicePath(profileDir)) continue;
      let prefs = "";
      try {
        prefs = await fs.readFile(path.join(profileDir, "prefs.js"), "utf8");
      } catch {
        continue;
      }
      for (const key of ["dataDir", "baseAttachmentPath"] as const) {
        const m = prefs.match(
          new RegExp(
            'user_pref\\("extensions\\.zotero\\.' +
              key +
              '",\\s*("(?:\\\\.|[^"\\\\])*")\\);',
          ),
        );
        if (!m) continue;
        try {
          const value = JSON.parse(m[1]);
          if (typeof value !== "string" || isUncOrDevicePath(value)) continue;
          if (key === "dataDir") {
            if ((await fs.stat(value)).isDirectory()) found.push(value);
          } else if (key === "baseAttachmentPath" && value) {
            base = value;
          }
        } catch {
          /* 单项目录失效时继续读取其他配置。 */
        }
      }
    }
  }
  const conventional = path.join(os.homedir(), "Zotero");
  try {
    if ((await fs.stat(conventional)).isDirectory()) found.push(conventional);
  } catch {}
  return { directories: [...new Set(found)], base };
}

/** 当本机 API 未返回 URL 时，安全推算 Zotero storage/attachments 回退路径，严防目录穿越与 UNC。 */
export async function fallbackPath(r: RecordItem, data: string, base: string) {
  const raw = r.path;
  if (raw.startsWith("storage:")) {
    const rel = raw.slice(8);
    return data &&
      !isUncOrDevicePath(data) &&
      rel &&
      rel !== "." &&
      rel !== ".." &&
      !/[\\/:]/.test(rel)
      ? path.join(data, "storage", r.key, rel)
      : "";
  }
  if (raw.startsWith("attachments:")) {
    if (!base || isUncOrDevicePath(base)) return "";
    const rel = raw.slice(12);
    if (path.isAbsolute(rel) || path.win32.isAbsolute(rel)) return "";
    const root = path.resolve(base),
      candidate = path.resolve(root, rel),
      within = path.relative(root, candidate);
    const escaped =
      !within ||
      within === ".." ||
      within.startsWith(".." + path.sep) ||
      within.startsWith("../") ||
      path.isAbsolute(within);
    return escaped ? "" : candidate;
  }
  if (raw && path.isAbsolute(raw) && !isUncOrDevicePath(raw)) return raw;
  if (
    data &&
    !isUncOrDevicePath(data) &&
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

/** 限量完整读取本机常规文件，循环读至 EOF 防短读截断，超限直接中止。 */
export async function readBounded(filename: string, limit: number) {
  if (
    !filename ||
    filename.includes("\0") ||
    !path.isAbsolute(filename) ||
    isUncOrDevicePath(filename)
  )
    throw Error("invalid_file_url");
  const f = await fs.open(filename, "r");
  try {
    const stat = await f.stat();
    if (!stat.isFile()) throw Error("card_download");
    if (stat.size > limit) throw Error("preview_too_large");
    const buffer = Buffer.allocUnsafe(limit + 1);
    let total = 0;
    while (total <= limit) {
      const { bytesRead } = await f.read(
        buffer,
        total,
        limit + 1 - total,
        total,
      );
      if (bytesRead === 0) break;
      total += bytesRead;
      if (total > limit) throw Error("preview_too_large");
    }
    return Buffer.from(buffer.subarray(0, total));
  } finally {
    await f.close();
  }
}
