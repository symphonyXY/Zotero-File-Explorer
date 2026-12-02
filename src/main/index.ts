// 主进程只负责窗口、系统集成和受限 IPC；文献业务留在 worker。
import {
  app,
  BrowserWindow,
  ipcMain,
  Tray,
  Menu,
  nativeImage,
  globalShortcut,
  shell,
  clipboard,
  dialog,
  nativeTheme,
} from "electron";
import { Worker } from "node:worker_threads";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { createWindow, icon, preferences, applyMaterial } from "./window-shell";
import { commands, type Command } from "../shared/bridge";
import { defaults, type Settings } from "../shared/models";
import { copyFiles } from "./windows-files";
import type { VerifiedBatch } from "./file-batch";
const smoke = process.argv.includes("--smoke"),
  dataArg = process.argv.find((a) => a.startsWith("--data-dir="));
app.setName("Zotero File Explorer");
app.setPath(
  "userData",
  dataArg
    ? path.resolve(dataArg.slice(11))
    : path.join(app.getPath("appData"), "ZoteroFileExplorer-Electron"),
);
let worker: Worker,
  main: BrowserWindow,
  quick: BrowserWindow,
  tray: Tray,
  quitting = false,
  draining = false,
  studioUsed = false,
  settings: Settings = structuredClone(defaults),
  timer: NodeJS.Timeout | undefined,
  syncing = false,
  sequence = 0;
const pending = new Map<
  number,
  { resolve: (v: any) => void; reject: (e: Error) => void }
>();
let clipboardWrites = Promise.resolve();
function copySelection(refs: unknown) {
  // Keep overlapping clicks in order through both verification and readback.
  const operation = clipboardWrites.then(async () => {
    const { paths, issues } = await rpc<VerifiedBatch>("files", refs);
    const count = paths.length ? await copyFiles(paths) : 0;
    return { count, issues };
  });
  clipboardWrites = operation.then(
    () => {},
    () => {},
  );
  return operation;
}
let draftReceipt:
  { requestId: string; finish: (ok: boolean) => void } | undefined;
function drainStudio(): Promise<void> {
  if (
    !studioUsed ||
    !main ||
    main.isDestroyed() ||
    main.webContents.isCrashed()
  )
    return Promise.resolve();
  return new Promise((resolve, reject) => {
    const requestId = randomUUID();
    // A stalled renderer cancels shutdown; a timeout must never discard a draft.
    const timeout = setTimeout(() => finish(false), 30000);
    function finish(ok: boolean) {
      clearTimeout(timeout);
      draftReceipt = undefined;
      ok ? resolve() : reject(Error("draft_flush_error"));
    }
    draftReceipt = { requestId, finish };
    main.webContents.send("zfe:event", { type: "flush", data: { requestId } });
  });
}
function rpc<T = any>(command: string, payload?: any): Promise<T> {
  return new Promise((resolve, reject) => {
    const id = ++sequence;
    pending.set(id, { resolve, reject });
    worker.postMessage({ id, command, payload });
  });
}
function broadcast(type: string, data: any) {
  for (const w of BrowserWindow.getAllWindows())
    if (!w.isDestroyed()) w.webContents.send("zfe:event", { type, data });
}
function allowed(event: Electron.IpcMainInvokeEvent | Electron.IpcMainEvent) {
  return (
    [main, quick].some(
      (w) => w && !w.isDestroyed() && w.webContents.id === event.sender.id,
    ) && event.senderFrame === event.sender.mainFrame
  );
}
function showMain() {
  if (main.isMinimized()) main.restore();
  main.show();
  main.focus();
}
function showQuick() {
  quick.show();
  quick.focus();
  quick.webContents.send("zfe:event", { type: "focus-search", data: true });
}
function registerHotkey(next: string) {
  if (smoke) return;
  const previous = settings.hotkey;
  if (next === previous && globalShortcut.isRegistered(next)) return;
  let success = false;
  try {
    success = globalShortcut.register(next, () =>
      quick.isVisible() ? quick.hide() : showQuick(),
    );
  } catch {}
  if (!success) throw Error("hotkey_failed");
  if (previous !== next) globalShortcut.unregister(previous);
}
function poll() {
  clearInterval(timer);
  if (smoke) return;
  timer = setInterval(() => {
    if (!syncing) void doSync().catch(() => {});
  }, settings.pollSeconds * 1000);
  timer.unref();
}
async function doSync(command = "sync") {
  if (syncing) throw Error("busy");
  syncing = true;
  try {
    return await rpc(command);
  } finally {
    syncing = false;
  }
}
async function call(
  event: Electron.IpcMainInvokeEvent,
  command: Command,
  p: any,
) {
  if (!allowed(event) || !commands.includes(command))
    throw Error("invalid_command");
  const w = BrowserWindow.fromWebContents(event.sender)!;
  switch (command) {
    case "search":
    case "search-selection":
      if (command === "search-selection" && w !== main)
        throw Error("invalid_command");
      return rpc(command, {
        scope: w === main ? "main" : "quick",
        request: p ?? {},
      });
    case "draft-flushed":
      if (
        w !== main ||
        !draftReceipt ||
        p?.requestId !== draftReceipt.requestId ||
        typeof p.ok !== "boolean"
      )
        throw Error("invalid_command");
      draftReceipt.finish(p.ok);
      return true;
    case "card-open":
    case "card-close":
    case "card-read":
    case "draft":
    case "card-save":
      if (w !== main) throw Error("invalid_command");
      studioUsed = true;
      return rpc(command, p);
    case "boot":
      return {
        ...(await rpc("boot")),
        system: {
          dark: nativeTheme.shouldUseDarkColors,
          ...(await preferences()),
        },
      };
    case "sync":
    case "rebuild":
      return doSync(command);
    case "settings": {
      const previous = settings;
      await rpc("validate-settings", p);
      registerHotkey(p.hotkey);
      try {
        if (!smoke)
          app.setLoginItemSettings({
            openAtLogin: p.autostart,
            path: app.getPath("exe"),
          });
        await rpc("settings", p);
        settings = p;
        poll();
        broadcast("settings", settings);
        return settings;
      } catch (e) {
        if (p.hotkey !== previous.hotkey) {
          globalShortcut.unregister(p.hotkey);
          globalShortcut.register(previous.hotkey, showQuick);
        }
        throw e;
      }
    }
    case "text-copy":
      if (typeof p !== "string" || p.length > 4 * 1024 * 1024)
        throw Error("invalid_text");
      clipboard.writeText(p);
      return true;
    case "file-action": {
      if (p.action === "copy") return copySelection(p.refs);
      const { paths } = await rpc<VerifiedBatch>("files", p.refs);
      if (!paths.length) throw Error("no_available_files");
      if (p.action === "paths" || p.action === "names") {
        clipboard.writeText(
          paths
            .map(p.action === "names" ? (v) => path.basename(v) : (v) => v)
            .join("\r\n"),
        );
        return paths.length;
      }
      if (p.action === "reveal") {
        shell.showItemInFolder(paths[0]);
        return true;
      }
      const target = p.action === "folder" ? path.dirname(paths[0]) : paths[0];
      if (!["open", "folder"].includes(p.action))
        throw Error("invalid_command");
      const error = await shell.openPath(target);
      if (error) throw Error("open_failed");
      return true;
    }
    case "pick-directory": {
      const r = await dialog.showOpenDialog(w, {
        properties: ["openDirectory"],
      });
      return r.canceled ? "" : r.filePaths[0];
    }
    case "files":
      return (await rpc<VerifiedBatch>("files", p)).paths;
    case "pick-file": {
      const r = await dialog.showOpenDialog(w, {
        properties: ["openFile"],
        filters: [
          { name: "Documents", extensions: ["pdf", "doc", "docx", "epub"] },
        ],
      });
      return r.canceled ? "" : r.filePaths[0];
    }
    case "window":
      if (p === "minimize") w.minimize();
      else if (p === "maximize")
        w.isMaximized() ? w.unmaximize() : w.maximize();
      else if (p === "close") w.close();
      else if (p === "main") showMain();
      else if (p === "hide") w.hide();
      else if (p === "quit") app.quit();
      return true;
    case "quick":
      showQuick();
      return true;
    case "pin":
      quick.setAlwaysOnTop(!!p);
      return !!p;
    default:
      return rpc(command, p);
  }
}
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (main) showMain();
  });
  void app
    .whenReady()
    .then(async () => {
      worker = new Worker(path.join(__dirname, "worker.cjs"), {
        workerData: { directory: app.getPath("userData") },
      });
      worker.on("message", (m) => {
        if (m.event) {
          broadcast(m.event, m.data);
          return;
        }
        const deferred = pending.get(m.id);
        if (!deferred) return;
        pending.delete(m.id);
        m.ok ? deferred.resolve(m.value) : deferred.reject(Error(m.error));
      });
      worker.on("error", (e) => {
        for (const p of pending.values()) p.reject(e as Error);
        pending.clear();
        broadcast("feedback", { kind: "error", message: "worker_failed" });
      });
      settings = (await rpc("boot")).settings;
      main = createWindow(
        () => settings,
        () => quitting,
      );
      quick = createWindow(
        () => settings,
        () => quitting,
        true,
      );
      ipcMain.handle("zfe:call", async (e, c, p) => {
        try {
          return { ok: true, value: await call(e, c, p) };
        } catch (error: any) {
          return { ok: false, error: error.message };
        }
      });
      ipcMain.on("zfe:drag", async (e, refs) => {
        if (!allowed(e)) return;
        try {
          const { paths: files } = await rpc<VerifiedBatch>("files", refs);
          if (files.length && !e.sender.isDestroyed())
            e.sender.startDrag({
              file: files[0],
              files,
              icon: nativeImage
                .createFromPath(
                  app.isPackaged
                    ? path.join(process.resourcesPath, "app.png")
                    : path.join(app.getAppPath(), "assets/icons/app.png"),
                )
                .resize({ width: 48, height: 48 }),
            });
          else
            broadcast("feedback", {
              kind: "error",
              message: "no_available_files",
            });
        } catch (error: any) {
          broadcast("feedback", { kind: "error", message: error.message });
        }
      });
      if (!smoke) {
        tray = new Tray(icon());
        tray.setToolTip("Zotero File Explorer");
        tray.setContextMenu(
          Menu.buildFromTemplate([
            { label: "文献工作区 / Library", click: showMain },
            { label: "快捷搜索 / Spotlight", click: showQuick },
            { type: "separator" },
            { label: "退出 / Quit", click: () => app.quit() },
          ]),
        );
        tray.on("double-click", showMain);
        try {
          registerHotkey(settings.hotkey);
        } catch {
          setTimeout(
            () =>
              broadcast("feedback", {
                kind: "error",
                message: "hotkey_failed",
              }),
            1200,
          );
        }
        poll();
      }
      nativeTheme.on("updated", () => {
        void preferences().then((p) => {
          for (const w of BrowserWindow.getAllWindows())
            applyMaterial(w, p.material);
          broadcast("system", { dark: nativeTheme.shouldUseDarkColors, ...p });
        });
      });
      app.on("activate", showMain);
    })
    .catch((error) => {
      dialog.showErrorBox("Zotero File Explorer", String(error.message));
      app.exit(1);
    });
}
app.on("before-quit", (e) => {
  if (quitting || !worker) return;
  e.preventDefault();
  if (draining) return;
  draining = true;
  void (async () => {
    try {
      await drainStudio();
      await rpc("flush");
      const bounds = main && !main.isDestroyed() && main.getNormalBounds();
      if (bounds) {
        const latest = (await rpc("boot")).settings;
        await rpc("settings", { ...latest, windowBounds: bounds });
      }
      quitting = true;
      clearInterval(timer);
      globalShortcut.unregisterAll();
      tray?.destroy();
      await worker.terminate();
      app.quit();
    } catch {
      draining = false;
      broadcast("quit-cancelled", true);
      broadcast("feedback", { kind: "error", message: "draft_flush_error" });
      if (main && !main.isDestroyed()) showMain();
    }
  })();
});
app.on("window-all-closed", () => {
  if (!quitting) app.quit();
});
