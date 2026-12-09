import { spawn } from "node:child_process";
import { createServer } from "vite";
import { build } from "esbuild";
import electron from "electron";
await build({
  entryPoints: {
    main: "src/main/index.ts",
    preload: "src/preload/index.ts",
    worker: "src/main/worker.ts",
  },
  outdir: "out",
  outExtension: { ".js": ".cjs" },
  bundle: true,
  platform: "node",
  format: "cjs",
  external: ["electron"],
});
const server = await createServer();
await server.listen();
const env = { ...process.env, ZFE_DEV_URL: "http://127.0.0.1:5173" };
delete env.ELECTRON_RUN_AS_NODE;
console.log("正在打开 Zotero File Explorer 主窗口 (http://127.0.0.1:5173)…");
const child = spawn(electron, ["."], {
  env,
  stdio: "inherit",
  windowsHide: false,
});
child.on("exit", async (code) => {
  await server.close();
  process.exit(code ?? 0);
});
