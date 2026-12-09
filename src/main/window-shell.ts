// 窗口壳层、安全会话边界与 Windows 系统偏好：用绝对路径 reg.exe + 缓存取代获焦冷启 PowerShell。
import { app, BrowserWindow, nativeTheme, screen, session } from "electron";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { execFile } from "node:child_process";
import { release } from "node:os";
import type { Settings } from "../shared/models";

const supportsMaterial =
  process.platform === "win32" && Number(release().split(".")[2]) >= 22621;

const SYSTEM_REG = path.join(
  process.env.SystemRoot || "C:\\Windows",
  "System32",
  "reg.exe",
);

// 仅隔离的冒烟/截图会话关闭 DWM acrylic 以便无损截图；生产桌面材质保持系统一致。
const captureSession =
  process.argv.some((a) => a.startsWith("--data-dir=") && a.length > 11) &&
  (process.argv.includes("--smoke") || process.argv.includes("--capture"));

/** 按系统深浅模式与透明偏好设置窗口材质与纯中性底色。 */
export function applyMaterial(w: BrowserWindow, enabled: boolean) {
  if (w.isDestroyed()) return;
  if (supportsMaterial)
    w.setBackgroundMaterial(enabled && !captureSession ? "acrylic" : "none");
  w.setBackgroundColor(
    enabled && !captureSession
      ? "#00000000"
      : nativeTheme.shouldUseDarkColors
        ? "#121214"
        : "#F5F5F7",
  );
}

const iconAsset = (name: string) =>
  app.isPackaged
    ? path.join(process.resourcesPath, name)
    : path.join(app.getAppPath(), "assets/icons", name);

/** 返回应用多帧彩色主图标路径。 */
export const icon = () => iconAsset("app.ico");

/** 校验并返回受信任的渲染页 URL；非打包开发模式下亦仅允许本机回环开发服务器。 */
export function uiUrl() {
  const dev = process.env.ZFE_DEV_URL;
  if (dev && !app.isPackaged) {
    try {
      const u = new URL(dev);
      if (
        u.protocol === "http:" &&
        (u.hostname === "127.0.0.1" || u.hostname === "localhost")
      )
        return u.href;
    } catch {}
  }
  return pathToFileURL(path.join(__dirname, "renderer/index.html")).href;
}

/** 核验 IPC 调用来源页面 URL 必须归属于本应用的受信任页面。 */
export function isTrustedRendererUrl(raw: string): boolean {
  if (!raw) return false;
  try {
    const expected = new URL(uiUrl());
    const actual = new URL(raw);
    if (expected.protocol === "file:") {
      return (
        actual.protocol === "file:" &&
        path.normalize(actual.pathname).toLowerCase() ===
          path.normalize(expected.pathname).toLowerCase()
      );
    }
    return actual.origin === expected.origin;
  } catch {
    return false;
  }
}

let sessionSecured = false;

/** 在默认会话安装统一权限拒绝与生产/开发分级 CSP 响应头策略。 */
export function installSessionSecurity() {
  if (sessionSecured) return;
  sessionSecured = true;
  const ses = session.defaultSession;
  ses.setPermissionRequestHandler((_wc, _perm, cb) => cb(false));
  ses.setPermissionCheckHandler(() => false);
  const devOrigin =
    !app.isPackaged && process.env.ZFE_DEV_URL
      ? (() => {
          try {
            const u = new URL(process.env.ZFE_DEV_URL);
            return u.hostname === "127.0.0.1" || u.hostname === "localhost"
              ? `${u.origin} ws://${u.host}`
              : "";
          } catch {
            return "";
          }
        })()
      : "";
  const csp = [
    "default-src 'self'",
    devOrigin ? "script-src 'self' 'unsafe-inline'" : "script-src 'self'",
    devOrigin
      ? "style-src 'self' 'unsafe-inline'"
      : "style-src 'self'; style-src-attr 'unsafe-inline'",
    "img-src 'self' data:",
    "font-src 'self'",
    devOrigin ? `connect-src 'self' ${devOrigin}` : "connect-src 'none'",
    "object-src 'none'",
    "frame-src 'none'",
    "form-action 'none'",
    "base-uri 'none'",
  ].join("; ");
  ses.webRequest.onHeadersReceived((details, callback) => {
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        "Content-Security-Policy": [csp],
      },
    });
  });
}

function visibleWindowBounds(bounds: Settings["windowBounds"]) {
  const primary = screen.getPrimaryDisplay().workArea;
  const width = Math.min(bounds?.width ?? 1440, primary.width);
  const height = Math.min(bounds?.height ?? 900, primary.height);
  if (bounds?.x === undefined || bounds?.y === undefined)
    return { width, height };
  const x = bounds.x,
    y = bounds.y;
  // 校验恢复坐标至少有 120×80 像素落在当前已连接显示器工作区内，防止拔掉副屏后窗口丢失。
  const onScreen = screen.getAllDisplays().some((d) => {
    const wa = d.workArea;
    const overlapW = Math.min(x + width, wa.x + wa.width) - Math.max(x, wa.x);
    const overlapH = Math.min(y + height, wa.y + wa.height) - Math.max(y, wa.y);
    return overlapW >= 120 && overlapH >= 80;
  });
  return onScreen ? { width, height, x, y } : { width, height };
}

/** 创建隔离沙箱窗口（主工作区或分栏快捷搜索窗），并挂载全部导航与生命周期护栏。 */
export function createWindow(
  getSettings: () => Settings,
  isQuitting: () => boolean,
  isQuick = false,
) {
  installSessionSecurity();
  const settings = getSettings();
  const resolved = visibleWindowBounds(settings.windowBounds);
  const w = new BrowserWindow({
    width: isQuick ? 860 : resolved.width,
    height: isQuick ? 560 : resolved.height,
    ...(isQuick || resolved.x === undefined
      ? {}
      : { x: resolved.x, y: resolved.y }),
    minWidth: isQuick ? 600 : 850,
    minHeight: isQuick ? 360 : 580,
    frame: false,
    show: false,
    backgroundColor: nativeTheme.shouldUseDarkColors ? "#121214" : "#F5F5F7",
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
      allowRunningInsecureContent: false,
      navigateOnDragDrop: false,
      devTools: !app.isPackaged,
      spellcheck: false,
    },
  });
  w.removeMenu();
  w.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  w.webContents.on("will-navigate", (e, url) => {
    if (!isTrustedRendererUrl(url)) e.preventDefault();
  });
  w.webContents.on("will-frame-navigate", (e) => {
    if (!e.isMainFrame || !isTrustedRendererUrl(e.url)) e.preventDefault();
  });
  w.webContents.on("will-redirect", (e, url) => {
    if (!isTrustedRendererUrl(url)) e.preventDefault();
  });
  w.webContents.on("will-attach-webview", (e) => e.preventDefault());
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
  for (const name of ["maximize", "unmaximize"] as const)
    w.on(name as "maximize", () => {
      if (!w.isDestroyed())
        w.webContents.send("zfe:event", {
          type: "maximized",
          data: w.isMaximized(),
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
    e.preventDefault();
    if (isQuick || getSettings().closeToTray) {
      w.hide();
    } else app.quit();
  });
  void w.loadURL(uiUrl() + (isQuick ? "#quick" : ""));
  return w;
}

type SystemPrefs = {
  transparent: boolean;
  animated: boolean;
  material: boolean;
};

let prefsCache: { value: SystemPrefs; expiresAt: number } | undefined;
let prefsInflight: Promise<SystemPrefs> | undefined;

/** 系统主题变化时立即作废偏好缓存，确保下次读取立即反映最新 Windows 透明/动画设置。 */
export function invalidatePreferencesCache() {
  prefsCache = undefined;
}

function queryRegDword(key: string, valueName: string): Promise<string> {
  return new Promise((resolve) => {
    execFile(
      SYSTEM_REG,
      ["query", key, "/v", valueName],
      { windowsHide: true, timeout: 2500 },
      (_err, stdout) => {
        const m = String(stdout ?? "").match(
          new RegExp(`${valueName}\\s+REG_\\w+\\s+(\\S+)`, "i"),
        );
        resolve(m?.[1] ?? "");
      },
    );
  });
}

/** 读取 Windows 透明效果与动画偏好，采用轻量 reg.exe + 15 秒缓存与并发去重，零 PowerShell 进程开销。 */
export async function preferences(force = false): Promise<SystemPrefs> {
  if (!force && prefsCache && Date.now() < prefsCache.expiresAt)
    return prefsCache.value;
  if (prefsInflight) return prefsInflight;
  prefsInflight = (async () => {
    const [transRaw, animRaw] =
      process.platform === "win32"
        ? await Promise.all([
            queryRegDword(
              "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize",
              "EnableTransparency",
            ),
            queryRegDword(
              "HKCU\\Control Panel\\Desktop\\WindowMetrics",
              "MinAnimate",
            ),
          ])
        : ["", ""];
    const transOff = transRaw === "0x0" || transRaw === "0";
    const animOff = animRaw === "0x0" || animRaw === "0";
    const transparent =
      !nativeTheme.shouldUseHighContrastColors &&
      !nativeTheme.prefersReducedTransparency &&
      !transOff;
    const value: SystemPrefs = {
      transparent,
      animated: !animOff,
      material: supportsMaterial && transparent && !captureSession,
    };
    prefsCache = { value, expiresAt: Date.now() + 15000 };
    return value;
  })().finally(() => {
    prefsInflight = undefined;
  });
  return prefsInflight;
}
