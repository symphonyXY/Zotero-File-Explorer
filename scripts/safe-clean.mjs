// 删除前逐文件验证边界/链接并写 SHA-256 清单；只接受调用者明确列出的目标。
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { createHash, randomUUID } from "node:crypto";
const root = path.resolve(import.meta.dirname, "..");
export const manifestRoot = path.join(
  process.env.LOCALAPPDATA || os.tmpdir(),
  "ZoteroFileExplorer-Maintenance",
);
export async function cleanup(
  targets,
  reason,
  {
    apply = false,
    label = "cleanup",
    allowTestLinks = false,
    allowInternalHardlinks = false,
  } = {},
) {
  const entries = [],
    directories = [];
  const boundary = root + path.sep;
  const inside = (p) => p.toLowerCase().startsWith(boundary.toLowerCase());
  async function walk(raw) {
    const absolute = path.resolve(root, raw);
    if (!inside(absolute))
      throw Error("Cleanup outside project refused: " + absolute);
    let stat;
    try {
      stat = await fs.lstat(absolute);
    } catch (e) {
      if (e.code === "ENOENT") return;
      throw e;
    }
    if (stat.isSymbolicLink()) {
      const target = await fs.readlink(absolute),
        resolved = path.resolve(path.dirname(absolute), target);
      if (
        !allowTestLinks ||
        !absolute
          .toLowerCase()
          .startsWith(path.join(root, "build").toLowerCase() + path.sep) ||
        !path.basename(absolute).endsWith("current") ||
        path.dirname(resolved).toLowerCase() !==
          path.dirname(absolute).toLowerCase() ||
        !inside(resolved)
      )
        throw Error("Reparse point refused: " + absolute);
      // 已验证的 pytest current 链接只解除链接本身，永不递归进入目标。
      entries.push({
        path: absolute,
        size: 0,
        mtimeMs: stat.mtimeMs,
        target,
        sha256: createHash("sha256").update(target).digest("hex"),
      });
      return;
    }
    const real = await fs.realpath(absolute);
    if (!inside(real))
      throw Error("Resolved cleanup path outside project: " + real);
    // 每个祖先同样检查，防止目标经父 junction 跳出项目。
    let parent = path.dirname(absolute);
    while (parent.toLowerCase() !== root.toLowerCase()) {
      if ((await fs.lstat(parent)).isSymbolicLink())
        throw Error("Linked parent refused: " + parent);
      parent = path.dirname(parent);
    }
    if (stat.isDirectory()) {
      for (const name of await fs.readdir(absolute))
        await walk(path.join(absolute, name));
      directories.push(absolute);
    } else {
      if (stat.nlink !== 1 && !allowInternalHardlinks)
        throw Error("Hard-linked file retained: " + absolute);
      const sha256 = createHash("sha256")
        .update(await fs.readFile(absolute))
        .digest("hex");
      entries.push({
        path: absolute,
        size: stat.size,
        mtimeMs: stat.mtimeMs,
        sha256,
        nlink: stat.nlink,
        inode: `${stat.dev}:${stat.ino}`,
      });
    }
  }
  for (const target of targets) await walk(target);
  for (const entry of entries.filter((e) => e.nlink > 1)) {
    const peers = entries.filter((e) => e.inode === entry.inode);
    if (peers.length !== entry.nlink)
      throw Error("Hard link outside approved targets retained: " + entry.path);
  }
  const id =
    new Date().toISOString().replaceAll(":", "-") +
    "-" +
    label +
    "-" +
    randomUUID().slice(0, 8);
  await fs.mkdir(manifestRoot, { recursive: true });
  const manifest = path.join(manifestRoot, id + ".json");
  const plan = {
    root,
    reason,
    apply,
    entries,
    directories,
    bytes: entries.reduce((a, e) => a + e.size, 0),
  };
  const handle = await fs.open(manifest, "wx");
  try {
    await handle.writeFile(JSON.stringify(plan, null, 2));
    await handle.sync();
  } finally {
    await handle.close();
  }
  const deleted = [];
  if (apply) {
    for (const e of entries) {
      const stat = await fs.lstat(e.path);
      if (e.target !== undefined) {
        if (!stat.isSymbolicLink() || (await fs.readlink(e.path)) !== e.target)
          throw Error("Link changed during cleanup: " + e.path);
        await fs.unlink(e.path);
        deleted.push(e.path);
        continue;
      }
      if (
        stat.isSymbolicLink() ||
        stat.nlink < 1 ||
        stat.nlink > e.nlink ||
        stat.size !== e.size ||
        stat.mtimeMs !== e.mtimeMs ||
        createHash("sha256")
          .update(await fs.readFile(e.path))
          .digest("hex") !== e.sha256
      )
        throw Error("File changed during cleanup: " + e.path);
      await fs.unlink(e.path);
      deleted.push(e.path);
    }
    for (const d of directories) await fs.rmdir(d);
    await fs.writeFile(
      manifest + ".result.json",
      JSON.stringify({ deleted, bytes: plan.bytes, completed: true }, null, 2),
    );
  }
  console.log(
    JSON.stringify({
      manifest,
      apply,
      files: entries.length,
      bytes: plan.bytes,
    }),
  );
  return { ...plan, manifest };
}
