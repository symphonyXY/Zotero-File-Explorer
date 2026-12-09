// 复用已锁定的 electron-builder NSIS 编译器，生成中英文无安装行为的 UI 夹具。
import fs from "node:fs/promises";
import path from "node:path";
import { spawn } from "node:child_process";
import { getMakeNsisPath } from "app-builder-lib/out/toolsets/windows.js";
import { buildInstallerDialogs } from "./installer-dialogs.mjs";
const root = path.resolve(import.meta.dirname, "..");
const pkg = JSON.parse(
  await fs.readFile(path.join(root, "package.json"), "utf8"),
);
const compiler = await getMakeNsisPath(undefined);
await buildInstallerDialogs();
await fs.mkdir(path.join(root, "out/qa"), { recursive: true });
for (const [language, locale] of [
  [2052, "zh"],
  [1033, "en"],
]) {
  const output = path.join(root, `out/qa/installer-preview-${locale}.exe`);
  await new Promise((resolve, reject) => {
    const child = spawn(
      compiler.path,
      [
        "-WX",
        "-INPUTCHARSET",
        "UTF8",
        "-V2",
        `-DPREVIEW_OUTPUT=${output}`,
        `-DPREVIEW_VERSION=${pkg.version}`,
        `-DPREVIEW_LANGUAGE=${language}`,
        `-DBRAND_DIR=${path.join(root, "assets/installer")}`,
        path.join(root, "scripts/installer-preview.nsi"),
      ],
      {
        cwd: root,
        env: { ...process.env, ...compiler.env },
        windowsHide: true,
        stdio: "inherit",
      },
    );
    child.on("error", reject);
    child.on("exit", (code) =>
      code === 0 ? resolve() : reject(Error(`NSIS UI preview failed: ${code}`)),
    );
  });
  console.log(`UI preview ready: ${output}`);
}
