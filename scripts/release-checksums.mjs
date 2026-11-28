// 安装包通过封装验收后生成标准 sha256sum 清单；验证只接受正式安装包文件名。
import fs from "node:fs/promises";
import { createReadStream } from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";

export const installerName = "ZoteroFileExplorer-Setup.exe";
export const checksumName = "SHA256SUMS.txt";

async function digest(directory) {
  const file = path.join(directory, installerName);
  const before = await fs.stat(file);
  if (!before.isFile()) throw Error("Installer is not a regular file");
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  const after = await fs.stat(file);
  if (
    before.size !== after.size ||
    before.mtimeMs !== after.mtimeMs ||
    before.ino !== after.ino
  )
    throw Error("Installer changed during checksum calculation");
  return hash.digest("hex");
}

export async function verifyReleaseChecksums(directory) {
  const text = await fs.readFile(path.join(directory, checksumName), "utf8");
  const match = /^([a-f0-9]{64})  ZoteroFileExplorer-Setup\.exe\r?\n$/.exec(
    text,
  );
  if (!match)
    throw Error("Invalid SHA256SUMS.txt format or installer filename");
  const sha256 = await digest(directory);
  if (sha256 !== match[1]) throw Error("Installer SHA-256 mismatch");
  return { filename: installerName, sha256 };
}

export async function writeReleaseChecksums(directory) {
  const sha256 = await digest(directory);
  const file = path.join(directory, checksumName);
  const temporary = file + ".tmp";
  // 若有上次中断的临时文件，保留现场并失败，不覆盖未知内容。
  const handle = await fs.open(temporary, "wx");
  try {
    await handle.writeFile(`${sha256}  ${installerName}\n`, "utf8");
    await handle.sync();
  } finally {
    await handle.close();
  }
  await fs.rename(temporary, file);
  return verifyReleaseChecksums(directory);
}

if (process.argv[1] && path.resolve(process.argv[1]) === import.meta.filename) {
  const directory = path.resolve(import.meta.dirname, "../release");
  const result = process.argv.includes("--verify")
    ? await verifyReleaseChecksums(directory)
    : await writeReleaseChecksums(directory);
  console.log(
    JSON.stringify(
      { checksumFile: "release/" + checksumName, ...result },
      null,
      2,
    ),
  );
}
