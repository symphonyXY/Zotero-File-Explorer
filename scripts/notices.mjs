// 随安装包携带离线第三方许可；Chromium 完整许可由 Electron 一起附带。
import fs from "node:fs/promises";
import path from "node:path";
const names = [
  "electron",
  "react",
  "react-dom",
  "lucide-react",
  "@fontsource/inter",
  "@tanstack/react-virtual",
  "@tanstack/virtual-core",
  "react-markdown",
  "remark-gfm",
];
let output =
  "# Third-party notices\n\nThis distribution bundles Electron/Chromium/Node.js and an offline React UI.\nElectron LICENSE and LICENSES.chromium.html are included next to the installed application.\nThe original application icon and project license are retained.\n\n";
for (const name of names) {
  const dir = path.join("node_modules", name),
    pkg = JSON.parse(await fs.readFile(path.join(dir, "package.json"), "utf8"));
  const files = await fs.readdir(dir),
    license = files.find((n) => /^(license|ofl)(\.|$)/i.test(n));
  output += `## ${name} ${pkg.version}\n\nLicense: ${typeof pkg.license === "string" ? pkg.license : JSON.stringify(pkg.license)}\n\n`;
  if (license)
    output +=
      "```text\n" +
      (await fs.readFile(path.join(dir, license), "utf8")) +
      "\n```\n\n";
}
// 收集渲染器打包的传递依赖许可，避免只列顶层依赖。
const lock = JSON.parse(await fs.readFile("package-lock.json", "utf8"));
for (const [key, pkg] of Object.entries(lock.packages)) {
  if (!key || pkg.dev || names.includes(key.replace("node_modules/", "")))
    continue;
  try {
    const dir = path.resolve(key),
      files = await fs.readdir(dir),
      license = files.find((n) => /^(license|copying|ofl)(\.|$)/i.test(n));
    if (license)
      output += `## ${key.replace("node_modules/", "")} ${pkg.version}\n\n\x60\x60\x60text\n${await fs.readFile(path.join(dir, license), "utf8")}\n\x60\x60\x60\n\n`;
  } catch {}
}
await fs.writeFile("THIRD_PARTY_NOTICES.md", output);
