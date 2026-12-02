// 只接受当前三段版本对应的安装包名，清单中的文本不作为文件路径使用。
import fs from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";

export const checksumName = "SHA256.txt";
export const notesName = "RELEASE_NOTES.md";
export function releaseNames(version) {
  if (!/^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)$/.test(version))
    throw Error("Invalid release version: " + version);
  return {
    directoryName: "v" + version,
    installerName: `ZoteroFileExplorer-v${version}-Setup.exe`,
  };
}

async function digest(file) {
  const handle = await fs.open(file, "r");
  try {
    const before = await handle.stat();
    if (!before.isFile()) throw Error("Installer is not a regular file");
    const hash = createHash("sha256");
    for await (const chunk of handle.createReadStream({ autoClose: false }))
      hash.update(chunk);
    const after = await fs.lstat(file);
    if (
      !after.isFile() ||
      before.size !== after.size ||
      before.mtimeMs !== after.mtimeMs ||
      before.ino !== after.ino ||
      before.dev !== after.dev
    )
      throw Error("Installer changed during checksum calculation");
    return hash.digest("hex");
  } finally {
    await handle.close();
  }
}

export async function verifyReleaseChecksums(directory, version) {
  const { installerName } = releaseNames(version);
  const text = await fs.readFile(path.join(directory, checksumName), "utf8");
  const match = /^([a-f0-9]{64})  ([^\r\n]+)\r?\n$/.exec(text);
  if (!match || match[2] !== installerName)
    throw Error("Invalid SHA256.txt format or installer filename");
  const sha256 = await digest(path.join(directory, installerName));
  if (sha256 !== match[1]) throw Error("Installer SHA-256 mismatch");
  return { filename: installerName, sha256 };
}

export async function writeReleaseChecksums(directory, version) {
  const { installerName } = releaseNames(version);
  const sha256 = await digest(path.join(directory, installerName));
  const file = path.join(directory, checksumName);
  const temporary = file + ".tmp";
  const handle = await fs.open(temporary, "wx");
  try {
    await handle.writeFile(`${sha256}  ${installerName}\n`, "utf8");
    await handle.sync();
  } finally {
    await handle.close();
  }
  await fs.rename(temporary, file);
  return verifyReleaseChecksums(directory, version);
}

if (import.meta.main) {
  const root = path.resolve(import.meta.dirname, "..");
  const { version } = JSON.parse(
    await fs.readFile(path.join(root, "package.json"), "utf8"),
  );
  const { directoryName } = releaseNames(version);
  const directory = path.join(root, "release", directoryName);
  const result = process.argv.includes("--verify")
    ? await verifyReleaseChecksums(directory, version)
    : await writeReleaseChecksums(directory, version);
  console.log(
    JSON.stringify(
      { checksumFile: path.join(directory, checksumName), ...result },
      null,
      2,
    ),
  );
}
