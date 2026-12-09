import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig(({ command }) => ({
  root: "src/renderer",
  base: "./",
  plugins: [
    react(),
    // 仅开发服务器会话允许连接本地 Vite HMR；正式构建产物严禁残留开发端口 CSP。
    {
      name: "dev-only-csp",
      transformIndexHtml(html, ctx) {
        if (command !== "serve") return html;
        const addr = ctx.server?.httpServer?.address();
        const port = typeof addr === "object" && addr ? addr.port : 5173;
        return html
          .replace("script-src 'self'", "script-src 'self' 'unsafe-inline'")
          .replace(
            "style-src 'self'; style-src-attr 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'none'",
            `style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self' http://127.0.0.1:${port} ws://127.0.0.1:${port}`,
          );
      },
    },
  ],
  build: {
    outDir: "../../out/renderer",
    emptyOutDir: true,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (
            id.includes("react-markdown") ||
            id.includes("remark-") ||
            id.includes("mdast-") ||
            id.includes("micromark") ||
            id.includes("unist-") ||
            id.includes("hast-")
          )
            return "markdown-vendor";
          if (id.includes("lucide-react")) return "icons-vendor";
          if (id.includes("node_modules/react") || id.includes("@tanstack/"))
            return "react-vendor";
          return undefined;
        },
      },
    },
  },
  server: { host: "127.0.0.1", port: 5173, strictPort: true },
}));
