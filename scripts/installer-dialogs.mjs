// 从锁定的 NSIS 模板生成加宽的对话框资源；纯 JS，不编译本机代码。
import fs from "node:fs/promises";
import path from "node:path";
import { NtExecutable, NtExecutableResource } from "resedit";
import { getMakeNsisPath } from "app-builder-lib/out/toolsets/windows.js";

const root = path.resolve(import.meta.dirname, "..");
const extraWidth = 84; // NSIS 默认外框 331u，加宽到 415u（约 25%）。

// DIALOGEX 的可变长度字段按 WORD 编码；控件头按 DWORD 对齐。
function dialogLayout(buffer) {
  if (buffer.readUInt16LE(0) !== 1 || buffer.readUInt16LE(2) !== 0xffff)
    throw Error("Expected a locked NSIS DIALOGEX resource");
  let offset = 26;
  function field() {
    const start = offset;
    let word = buffer.readUInt16LE(offset);
    offset += 2;
    if (word === 0xffff) {
      const ordinal = buffer.readUInt16LE(offset);
      offset += 2;
      return ordinal;
    }
    while (word) {
      word = buffer.readUInt16LE(offset);
      offset += 2;
    }
    return buffer.toString("utf16le", start, offset - 2);
  }
  field(); // menu
  field(); // class
  field(); // title
  if (buffer.readUInt32LE(12) & 0x40) {
    offset += 6; // point size, weight, italic, charset
    field(); // typeface
  }
  const controls = [];
  for (let i = 0; i < buffer.readUInt16LE(16); i++) {
    offset = (offset + 3) & ~3;
    const at = offset;
    offset += 24;
    const controlClass = field();
    field(); // title or resource ordinal
    const extra = buffer.readUInt16LE(offset);
    offset += 2 + extra;
    if (offset > buffer.length) throw Error("Truncated NSIS dialog control");
    controls.push({
      at,
      id: buffer.readUInt32LE(at + 20),
      style: buffer.readUInt32LE(at + 8),
      x: buffer.readInt16LE(at + 12),
      width: buffer.readInt16LE(at + 16),
      controlClass,
    });
  }
  return { width: buffer.readInt16LE(22), controls };
}

function widenDialog(original, outer) {
  const source = Buffer.from(original);
  const buffer = Buffer.from(source);
  const { width, controls } = dialogLayout(buffer);
  if (outer && width !== 331)
    throw Error("NSIS outer template changed; review the dialog layout");
  buffer.writeInt16LE(width + extraWidth, 22);
  for (const control of controls) {
    const { at, id, x, width: controlWidth, controlClass, style } = control;
    // 外框按钮与右上角图片仅右移；保留字体、按钮大小、垂直位置及交互 ID。
    const rightAnchored = outer
      ? [1, 2, 3, 1039, 1046].includes(id)
      : controlClass === 0x80 &&
        [0, 1].includes(style & 0xf) &&
        x + controlWidth >= width - 30;
    if (outer && id === 1046) {
      // AspectFitHeight 只在容器足够宽时右对齐。为不同语言字体的
      // 水平 dialog unit 留足空间，避免宽图越过窗口右边缘。
      buffer.writeInt16LE(width + extraWidth - 128, at + 12);
      buffer.writeInt16LE(128, at + 16);
    } else if (outer && [1037, 1038].includes(id))
      buffer.writeInt16LE(width + extraWidth - 128 - x - 10, at + 16);
    else if (rightAnchored) buffer.writeInt16LE(x + extraWidth, at + 12);
    else if (controlClass === 0x81 || x + controlWidth >= width - 30)
      buffer.writeInt16LE(controlWidth + extraWidth, at + 16);
  }
  // 回读验证：只允许宽度或水平位置改变，原生安装/提权/升级控件保持不变。
  const updated = dialogLayout(buffer);
  if (updated.width !== width + extraWidth)
    throw Error("NSIS dialog width did not update");
  const allowed = new Set([22, 23]);
  for (const { at } of controls)
    for (const start of [at + 12, at + 16]) {
      allowed.add(start);
      allowed.add(start + 1);
    }
  for (let i = 0; i < buffer.length; i++)
    if (buffer[i] !== source[i] && !allowed.has(i))
      throw Error("Unexpected NSIS resource modification");
  return buffer;
}

export async function buildInstallerDialogs() {
  const compiler = await getMakeNsisPath(undefined);
  const output = path.join(root, "out/installer-ui");
  await fs.mkdir(output, { recursive: true });
  for (const name of ["modern.exe", "modern_headerbmpr.exe"]) {
    const source = path.join(compiler.env.NSISDIR, "Contrib/UIs", name);
    const executable = NtExecutable.from(await fs.readFile(source));
    const resources = NtExecutableResource.from(executable);
    const dialogs = resources.entries.filter((entry) => entry.type === 5);
    if (!dialogs.some((entry) => entry.id === 105))
      throw Error("Missing NSIS outer dialog");
    for (const entry of dialogs) {
      const widened = widenDialog(entry.bin, entry.id === 105);
      entry.bin = widened.buffer.slice(
        widened.byteOffset,
        widened.byteOffset + widened.byteLength,
      );
    }
    resources.outputResource(executable);
    const generated = Buffer.from(executable.generate());
    const reread = NtExecutableResource.from(NtExecutable.from(generated));
    for (const expected of dialogs) {
      const actual = reread.entries.find(
        (entry) =>
          entry.type === 5 &&
          entry.id === expected.id &&
          entry.lang === expected.lang,
      );
      if (!actual || !Buffer.from(actual.bin).equals(Buffer.from(expected.bin)))
        throw Error("NSIS dialog resource round-trip failed");
    }
    await fs.writeFile(path.join(output, name), generated);
  }
  console.log(
    "NSIS dialogs: 331u → 415u, original control IDs and button sizes preserved",
  );
}
