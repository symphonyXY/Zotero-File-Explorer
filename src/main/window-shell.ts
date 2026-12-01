// 窗口壳层和 Windows 系统偏好，保持窗口隔离、安全与即时隐藏。
import { app, BrowserWindow, nativeTheme, screen } from "electron";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { execFile } from "node:child_process";
import { release } from "node:os";
import type { Settings } from "../shared/models";
const supportsMaterial =
  process.platform === "win32" && Number(release().split(".")[2]) >= 22621;
// DWM acrylic cannot be captured reliably by Chromium on Windows. Only explicit,
// isolated QA sessions use an opaque native backing; CSS glass remains active.
const captureSession =
  process.argv.some((a) => a.startsWith("--data-dir=")) &&
  (process.argv.includes("--smoke") || process.argv.includes("--capture"));
export function applyMaterial(w: BrowserWindow, enabled: boolean) {
  if (w.isDestroyed()) return;
  if (supportsMaterial)
    w.setBackgroundMaterial(enabled && !captureSession ? "acrylic" : "none");
  w.setBackgroundColor(
    enabled && !captureSession
      ? "#00000000"
      : nativeTheme.shouldUseDarkColors
        ? "#0d1018"
        : "#f3f5f9",
  );
}
const iconAsset = (name: string) =>
  app.isPackaged
    ? path.join(process.resourcesPath, name)
    : path.join(app.getAppPath(), "assets/icons", name);
export const icon = () => iconAsset("app.ico");
function uiUrl() {
  return process.env.ZFE_DEV_URL && !app.isPackaged
    ? process.env.ZFE_DEV_URL
    : pathToFileURL(path.join(__dirname, "renderer/index.html")).href;
}
export function createWindow(
  getSettings: () => Settings,
  isQuitting: () => boolean,
  isQuick = false,
) {
  const settings = getSettings();
  const bounds = settings.windowBounds ?? { width: 1440, height: 900 };
  const work = screen.getPrimaryDisplay().workAreaSize;
  const w = new BrowserWindow({
    width: isQuick ? 760 : Math.min(bounds.width, work.width),
    height: isQuick ? 560 : Math.min(bounds.height, work.height),
    minWidth: isQuick ? 560 : 850,
    minHeight: isQuick ? 340 : 580,
    frame: false,
    show: false,
    backgroundColor: nativeTheme.shouldUseDarkColors ? "#0b0c10" : "#f5f5f7",
    icon: icon(),
    title: "Zotero File Explorer",
    resizable: true,
    skipTaskbar: isQuick,
    roundedCorners: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      spellcheck: false,
    },
  });
  w.removeMenu();
  w.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  w.webContents.on("will-navigate", (e) => e.preventDefault());
  w.webContents.on("will-attach-webview", (e) => e.preventDefault());
  w.webContents.session.setPermissionRequestHandler((_wc, _perm, cb) =>
    cb(false),
  );
  w.on("ready-to-show", () => {
    void preferences().then((p) => {
      applyMaterial(w, p.material);
      if (!isQuick && !w.isDestroyed()) w.show();
    });
  });
  for (const name of [
    "show",
    "hide",
    "minimize",
    "restore",
    "focus",
    "blur",
  ] as const)
    w.on(name as "show", () => {
      if (!w.isDestroyed())
        w.webContents.send("zfe:event", {
          type: "visibility",
          data: w.isVisible() && !w.isMinimized() && w.isFocused(),
        });
    });
  w.on("focus", () => {
    void preferences().then((p) => {
      if (!w.isDestroyed()) {
        applyMaterial(w, p.material);
        w.webContents.send("zfe:event", {
          type: "system",
          data: { dark: nativeTheme.shouldUseDarkColors, ...p },
        });
      }
    });
  });
  w.on("close", (e) => {
    if (isQuitting()) return;
    if (isQuick || getSettings().closeToTray) {
      e.preventDefault();
      w.hide();
    } else app.quit();
  });
  void w.loadURL(uiUrl() + (isQuick ? "#quick" : ""));
  return w;
}
export async function preferences() {
  return new Promise<{
    transparent: boolean;
    animated: boolean;
    material: boolean;
  }>((resolve) => {
    execFile(
      "powershell.exe",
      [
        "-NoProfile",
        "-NonInteractive",
        "-Command",
        "$t=(Get-ItemProperty 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize' -ErrorAction SilentlyContinue).EnableTransparency; $a=(Get-ItemProperty 'HKCU:\\Control Panel\\Desktop\\WindowMetrics' -ErrorAction SilentlyContinue).MinAnimate; [Console]::Write(\"$t,$a\")",
      ],
      { windowsHide: true, timeout: 5000 },
      (_e, out) => {
        const transparent =
          !nativeTheme.shouldUseHighContrastColors &&
          !nativeTheme.prefersReducedTransparency &&
          out.trim().split(",")[0] !== "0";
        resolve({
          transparent,
          animated: out.trim().split(",")[1] !== "0",
          material: supportsMaterial && transparent && !captureSession,
        });
      },
    );
  });
}
