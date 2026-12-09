// 三个隔离入口分别构建；不把 Node 能力带进页面。
import { build } from "esbuild";
import { build as viteBuild } from "vite";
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
  target: "node22",
  format: "cjs",
  external: ["electron"],
  sourcemap: false,
});
await viteBuild();
