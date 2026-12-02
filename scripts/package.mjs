// 在本轮私有目录中构建和验收，只将完整的版本目录一次移入交付区。
import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { cleanup } from "./safe-clean.mjs";
import {
  checksumName,
  notesName,
  releaseNames,
  verifyReleaseChecksums,
  writeReleaseChecksums,
} from "./release-checksums.mjs";

const root = path.resolve(import.meta.dirname, "..");
const env = { ...process.env, CSC_IDENTITY_AUTO_DISCOVERY: "false" };
delete env.ELECTRON_RUN_AS_NODE;
function run(args) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, args, {
      cwd: root,
      env,
      stdio: "inherit",
      windowsHide: true,
    });
    child.on("error", reject);
    child.on("exit", (code) =>
      code === 0
        ? resolve()
        : reject(Error("Build step failed: " + args.join(" "))),
    );
  });
}

async function ordinaryDirectory(directory) {
  await fs.mkdir(directory, { recursive: true });
  if (!(await fs.lstat(directory)).isDirectory())
    throw Error("Expected ordinary directory: " + directory);
}

export async function publishCandidate(candidate, release, version) {
  const { directoryName, installerName } = releaseNames(version);
  const entries = await fs.readdir(candidate, { withFileTypes: true });
  const expected = new Set([installerName, checksumName, notesName]);
  if (
    entries.length !== expected.size ||
    entries.some((e) => !e.isFile() || !expected.has(e.name))
  )
    throw Error("Incomplete or unexpected release contents: " + candidate);
  const { sha256 } = await verifyReleaseChecksums(candidate, version);
  await ordinaryDirectory(release);
  const destination = path.join(release, directoryName);
  try {
    await fs.lstat(destination);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    try {
      await fs.rename(candidate, destination);
      return { published: true, destination, sha256 };
    } catch (renameError) {
      // Windows may return EPERM when another build won the rename.
      if (!["ENOTEMPTY", "EEXIST", "EPERM"].includes(renameError.code))
        throw renameError;
      await fs.lstat(destination);
    }
  }
  return { published: false, destination, sha256 };
}

async function main() {
  const { version } = JSON.parse(
    await fs.readFile(path.join(root, "package.json"), "utf8"),
  );
  const { directoryName, installerName } = releaseNames(version);
  const notes = path.join(root, "docs/releases", directoryName + ".md");
  await fs.access(notes);
  const out = path.join(root, "out");
  await ordinaryDirectory(out);
  await run(["node_modules/typescript/bin/tsc", "--noEmit"]);
  await run(["node_modules/vitest/vitest.mjs", "run"]);
  await run(["scripts/notices.mjs"]);
  await run(["scripts/build-installer-assets.mjs"]);
  await run(["scripts/build.mjs"]);

  const session = await fs.mkdtemp(path.join(out, "package-"));
  const work = path.join(session, "work");
  const output = path.join(work, "builder");
  const qa = path.join(work, "qa");
  await fs.mkdir(work);
  await fs.mkdir(qa);
  console.log("NSIS work directory: " + session);
  await run([
    "node_modules/electron-builder/cli.js",
    "--win",
    "nsis",
    "--x64",
    "--publish",
    "never",
    "--config.directories.output=" + output,
  ]);
  const exe = path.join(output, installerName);
  if ((await fs.stat(exe)).size < 40 * 1024 * 1024)
    throw Error("Incomplete installer");
  const payloadReport = path.join(work, "installer-payload.json");
  await run([
    "scripts/verify-installer-payload.mjs",
    exe,
    work,
    version,
    payloadReport,
  ]);
  await run([
    "scripts/smoke.mjs",
    "--executable=" +
      path.join(output, "win-unpacked", "Zotero File Explorer.exe"),
    "--qa-dir=" + qa,
  ]);

  const candidate = path.join(session, directoryName);
  await fs.mkdir(candidate);
  await fs.rename(exe, path.join(candidate, installerName));
  await fs.copyFile(notes, path.join(candidate, notesName));
  await writeReleaseChecksums(candidate, version);
  const { published, destination, sha256 } = await publishCandidate(
    candidate,
    path.join(root, "release"),
    version,
  );
  if (!published) {
    await cleanup(
      [work],
      "Verified NSIS rebuild intermediates; candidate retained",
      {
        apply: true,
        label: "package",
      },
    );
    console.log(
      "Existing delivery retained: " +
        destination +
        "\nVerified rebuild ready: " +
        path.join(candidate, installerName) +
        "\nCandidate SHA256 " +
        sha256,
    );
    return;
  }
  const final = path.join(destination, installerName);
  const validation = path.join(root, "docs/validation");
  await fs.mkdir(validation, { recursive: true });
  await fs.copyFile(
    payloadReport,
    path.join(validation, "installer-payload.json"),
  );
  const relative = path.posix.join("release", directoryName);
  await fs.writeFile(
    path.join(validation, "installer.json"),
    JSON.stringify(
      {
        date: new Intl.DateTimeFormat("sv-SE").format(new Date()),
        version,
        filename: path.posix.join(relative, installerName),
        bytes: (await fs.stat(final)).size,
        sha256,
        checksumFile: path.posix.join(relative, checksumName),
        releaseNotes: path.posix.join(relative, notesName),
        signature: "unsigned",
        offlineNsis: true,
      },
      null,
      2,
    ) + "\n",
  );
  // 只刷新这次封装冒烟实际生成的证据。开发冒烟和 benchmark 有独立记录。
  for (const name of [
    "smoke-packaged.json",
    "workspace-light.png",
    "settings-dark.png",
    "studio.png",
  ])
    await fs.copyFile(path.join(qa, name), path.join(validation, name));
  await cleanup([session], "Verified NSIS session after versioned delivery", {
    apply: true,
    label: "package",
  });
  console.log("Offline installer ready: " + final + "\nSHA256 " + sha256);
}

if (import.meta.main) await main();
