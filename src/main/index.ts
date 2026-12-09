// 主进程：窗口管理、受限 IPC 白名单与参数校验、Worker 崩溃自愈、本地导出及安全退出。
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
  safeStorage,
} from "electron";
import { Worker } from "node:worker_threads";
import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import { readFileSync } from "node:fs";
import path from "node:path";
import { atomicJson } from "./store";
import {
  createWindow,
  icon,
  preferences,
  applyMaterial,
  invalidatePreferencesCache,
  isTrustedRendererUrl,
} from "./window-shell";
import { commands, type Command } from "../shared/bridge";
import { defaults, type Settings } from "../shared/models";
import { copyFiles, closeClipboardHelper } from "./windows-files";
import type { VerifiedBatch } from "./file-batch";

const smoke = process.argv.includes("--smoke"),
  dataArg = process.argv.find((a) => a.startsWith("--data-dir=")),
  customDataDir = dataArg ? dataArg.slice(11).trim() : "";

app.setName("Zotero File Explorer");
app.setPath(
  "userData",
  customDataDir
    ? path.resolve(customDataDir)
    : path.join(app.getPath("appData"), "ZoteroFileExplorer-Electron"),
);

// 允许返回给渲染进程的受控错误码白名单，严防系统底层路径或栈信息泄露。
const SAFE_ERRORS = new Set([
  "invalid_command",
  "invalid_settings",
  "invalid_api_url",
  "invalid_api_path",
  "invalid_key",
  "invalid_list",
  "invalid_group",
  "invalid_inventory",
  "invalid_index",
  "invalid_overrides",
  "invalid_drafts",
  "invalid_draft",
  "invalid_card",
  "invalid_cards",
  "invalid_card_templates",
  "invalid_override",
  "invalid_selection",
  "invalid_text",
  "invalid_file_url",
  "invalid_version",
  "selection_changed",
  "no_available_files",
  "primary_original_only",
  "hotkey_failed",
  "clipboard_failed",
  "clipboard_timeout",
  "open_failed",
  "offline",
  "api_disabled",
  "api_error",
  "not_found",
  "unsupported_api",
  "unexpected_redirect",
  "response_too_large",
  "instance_changed",
  "library_changed_during_sync",
  "incomplete_inventory",
  "too_many_pages",
  "busy",
  "worker_failed",
  "worker_timeout",
  "draft_flush_error",
  "preview_too_large",
  "card_none",
  "card_multiple",
  "card_download",
  "card_encoding",
  "card_version",
  "card_personal",
  "card_parent",
  "card_changed",
  "card_conflict",
  "card_authorization",
  "card_denied",
  "card_rate_limit",
  "card_write_failed",
  "unexpected_upload",
  "export_failed",
  "index_recovered",
]);

function safeErrorCode(error: unknown): string {
  const msg = error instanceof Error ? error.message : String(error ?? "");
  return SAFE_ERRORS.has(msg) ? msg : "api_error";
}

let worker: Worker | undefined,
  workerAlive = false,
  workerRestarts = 0,
  main: BrowserWindow,
  quick: BrowserWindow,
  tray: Tray,
  cachedDragIcon: Electron.NativeImage | undefined,
  quitting = false,
  draining = false,
  studioUsed = false,
  settings: Settings = structuredClone(defaults),
  timer: NodeJS.Timeout | undefined,
  pollFailures = 0,
  syncing = false,
  sequence = 0;

// 仅允许将本次会话内由原生文件选择对话框返回的路径用于手动重定位，杜绝页面伪造任意路径。
const pickedPaths = new Set<string>();

const pending = new Map<
  number,
  {
    resolve: (v: any) => void;
    reject: (e: Error) => void;
    timer: NodeJS.Timeout;
  }
>();

let clipboardWrites = Promise.resolve();
function copySelection(refs: unknown) {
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
  | { requestId: string; finish: (ok: boolean) => void }
  | undefined;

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

function failPending(err: Error) {
  for (const p of pending.values()) {
    clearTimeout(p.timer);
    p.reject(err);
  }
  pending.clear();
}

interface SavedZoteroAuth {
  apiUrl: string;
  instance: string;
  key: string;
}

const authFilePath = () => path.join(app.getPath("userData"), "zotero-auth.json");
let authWriteChain: Promise<void> = Promise.resolve();

/** 使用 Windows DPAPI (safeStorage) 读取已记住的 Zotero 10 写入授权；未加密环境绝不降级明文。 */
function loadSavedZoteroAuth(): SavedZoteroAuth | null {
  try {
    if (!safeStorage.isEncryptionAvailable()) return null;
    const raw = JSON.parse(readFileSync(authFilePath(), "utf8"));
    if (
      !raw ||
      raw.version !== 1 ||
      typeof raw.apiUrl !== "string" ||
      typeof raw.instance !== "string" ||
      typeof raw.cipher !== "string" ||
      !raw.cipher
    )
      return null;
    const key = safeStorage.decryptString(Buffer.from(raw.cipher, "base64"));
    return key ? { apiUrl: raw.apiUrl, instance: raw.instance, key } : null;
  } catch {
    return null;
  }
}

/** 串行持久化或删除 DPAPI 加密后的 Zotero 10 授权凭据。 */
function persistZoteroAuth(record: SavedZoteroAuth | null) {
  authWriteChain = authWriteChain
    .catch(() => {})
    .then(async () => {
      if (!record) {
        await fs.unlink(authFilePath()).catch(() => {});
        return;
      }
      if (!safeStorage.isEncryptionAvailable()) return;
      const cipher = safeStorage.encryptString(record.key).toString("base64");
      await atomicJson(authFilePath(), {
        version: 1,
        apiUrl: record.apiUrl,
        instance: record.instance,
        cipher,
      });
    });
}

/** 启动后台工作线程并挂载异常退出自动恢复机制，避免 Worker 异常导致程序永久假死。 */
function spawnWorker() {
  const instance = new Worker(path.join(__dirname, "worker.cjs"), {
    workerData: {
      directory: app.getPath("userData"),
      initialAuth: loadSavedZoteroAuth(),
    },
  });
  worker = instance;
  workerAlive = true;
  instance.on("message", (m) => {
    // 内部加密凭据同步消息仅由主进程处理，绝不向渲染进程广播。
    if (Object.hasOwn(m, "authPersist")) {
      persistZoteroAuth(m.authPersist ?? null);
      return;
    }
    if (m.event) {
      broadcast(m.event, m.data);
      return;
    }
    const deferred = pending.get(m.id);
    if (!deferred) return;
    clearTimeout(deferred.timer);
    pending.delete(m.id);
    m.ok ? deferred.resolve(m.value) : deferred.reject(Error(m.error));
  });
  const handleCrash = () => {
    if (worker !== instance) return;
    workerAlive = false;
    failPending(Error("worker_failed"));
    if (quitting) return;
    if (workerRestarts < 3) {
      workerRestarts++;
      broadcast("feedback", { kind: "busy", message: "reconnecting" });
      setTimeout(() => {
        if (!quitting) {
          spawnWorker();
          broadcast("worker-restarted", true);
        }
      }, 400 * workerRestarts);
    } else {
      broadcast("feedback", { kind: "error", message: "worker_failed" });
    }
  };
  instance.on("error", handleCrash);
  instance.on("exit", (code) => {
    if (code !== 0) handleCrash();
    else if (worker === instance) workerAlive = false;
  });
}

function rpc<T = any>(
  command: string,
  payload?: any,
  timeoutMs = [
    "sync",
    "rebuild",
    "poll-sync",
    "card-save",
    "card-quick-save",
    "card-delete",
  ].includes(command)
    ? 180000
    : 30000,
): Promise<T> {
  if (!worker || !workerAlive) return Promise.reject(Error("worker_failed"));
  return new Promise((resolve, reject) => {
    const id = ++sequence;
    const timeout = setTimeout(() => {
      pending.delete(id);
      reject(Error("worker_timeout"));
    }, timeoutMs);
    pending.set(id, { resolve, reject, timer: timeout });
    try {
      worker!.postMessage({ id, command, payload });
    } catch {
      clearTimeout(timeout);
      pending.delete(id);
      reject(Error("worker_failed"));
    }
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
    ) &&
    event.senderFrame === event.sender.mainFrame &&
    isTrustedRendererUrl(event.senderFrame?.url ?? "")
  );
}

function showMain() {
  if (!main || main.isDestroyed()) return;
  if (main.isMinimized()) main.restore();
  main.show();
  main.focus();
}

function showQuick() {
  if (!quick || quick.isDestroyed()) return;
  quick.show();
  quick.focus();
  quick.webContents.send("zfe:event", { type: "focus-search", data: true });
}

const toggleQuick = () => {
  if (!quick || quick.isDestroyed()) return;
  quick.isVisible() ? quick.hide() : showQuick();
};

function registerHotkey(next: string) {
  if (smoke) return;
  const previous = settings.hotkey;
  if (next === previous && globalShortcut.isRegistered(next)) return;
  let success = false;
  try {
    success = globalShortcut.register(next, toggleQuick);
  } catch {}
  if (!success) throw Error("hotkey_failed");
  if (previous !== next) globalShortcut.unregister(previous);
}

function schedulePoll() {
  clearTimeout(timer);
  if (smoke) return;
  const baseMs = settings.pollSeconds * 1000;
  // Zotero 离线时指数退避（上限 10 分钟），避免后台反复无效请求。
  const delayMs = pollFailures
    ? Math.min(baseMs * Math.pow(2, Math.min(pollFailures, 4)), 600000)
    : baseMs;
  timer = setTimeout(() => {
    if (quitting) return;
    if (!syncing) {
      void doSync("poll-sync")
        .then(() => {
          pollFailures = 0;
        })
        .catch(() => {
          pollFailures++;
        })
        .finally(() => schedulePoll());
    } else schedulePoll();
  }, delayMs);
  timer.unref();
}

async function doSync(command = "sync") {
  if (syncing) throw Error("busy");
  syncing = true;
  try {
    const res = await rpc(command);
    pollFailures = 0;
    return res;
  } finally {
    syncing = false;
  }
}

function dragIcon(): Electron.NativeImage {
  if (!cachedDragIcon || cachedDragIcon.isEmpty()) {
    cachedDragIcon = nativeImage
      .createFromPath(
        app.isPackaged
          ? path.join(process.resourcesPath, "app.png")
          : path.join(app.getAppPath(), "assets/icons/app.png"),
      )
      .resize({ width: 48, height: 48 });
  }
  return cachedDragIcon;
}

function sanitizeExportName(title: string, fallbackKey: string): string {
  const cleaned = title
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80);
  return (cleaned || fallbackKey) + ".md";
}

async function call(
  event: Electron.IpcMainInvokeEvent,
  command: Command,
  p: any,
) {
  if (!allowed(event) || !commands.includes(command))
    throw Error("invalid_command");
  const w = BrowserWindow.fromWebContents(event.sender);
  if (!w || w.isDestroyed()) throw Error("invalid_command");
  switch (command) {
    case "search":
    case "search-selection":
      if (command === "search-selection" && w !== main)
        throw Error("invalid_command");
      return rpc(command, {
        scope: w === main ? "main" : "quick",
        request: p && typeof p === "object" ? p : {},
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
    case "card-quick-save":
    case "card-delete":
    case "card-auth-status":
    case "card-auth-revoke":
    case "draft":
    case "card-save":
      if (w !== main) throw Error("invalid_command");
      if (["card-open", "draft"].includes(command)) studioUsed = true;
      return rpc(command, p);
    case "card-peek":
      return rpc(command, p);
    case "card-export": {
      if (w !== main) throw Error("invalid_command");
      const items = await rpc<{ title: string; key: string; text: string }[]>(
        "card-export-data",
        p,
      );
      if (!items.length) throw Error("card_none");
      if (!p?.all && items.length === 1) {
        const res = await dialog.showSaveDialog(w, {
          defaultPath: sanitizeExportName(items[0].title, items[0].key),
          filters: [{ name: "Markdown", extensions: ["md"] }],
        });
        if (res.canceled || !res.filePath) return { count: 0 };
        await fs.writeFile(res.filePath, items[0].text, "utf8");
        return { count: 1, path: res.filePath };
      }
      const picked = await dialog.showOpenDialog(w, {
        properties: ["openDirectory", "createDirectory"],
      });
      if (picked.canceled || !picked.filePaths[0]) return { count: 0 };
      const outDir = path.join(
        picked.filePaths[0],
        "Zotero-Paper-Cards-" + new Date().toISOString().slice(0, 10),
      );
      await fs.mkdir(outDir, { recursive: true });
      const used = new Set<string>();
      for (const item of items) {
        let name = sanitizeExportName(item.title, item.key);
        if (used.has(name.toLowerCase()))
          name = name.replace(/\.md$/i, `-${item.key}.md`);
        used.add(name.toLowerCase());
        await fs.writeFile(path.join(outDir, name), item.text, "utf8");
      }
      return { count: items.length, path: outDir };
    }
    case "boot":
      return {
        ...(await rpc("boot")),
        system: {
          dark: nativeTheme.shouldUseDarkColors,
          ...(await preferences()),
        },
        maximized: w.isMaximized(),
      };
    case "sync":
    case "rebuild":
      return doSync(command);
    case "settings": {
      const previous = settings;
      const clean = await rpc<Settings>("validate-settings", p);
      registerHotkey(clean.hotkey);
      let loginChanged = false;
      try {
        if (!smoke && clean.autostart !== previous.autostart) {
          app.setLoginItemSettings({
            openAtLogin: clean.autostart,
            path: app.getPath("exe"),
          });
          loginChanged = true;
        }
        const saved = await rpc<Settings>("settings", clean);
        settings = saved;
        schedulePoll();
        broadcast("settings", settings);
        return settings;
      } catch (e) {
        if (clean.hotkey !== previous.hotkey) {
          globalShortcut.unregister(clean.hotkey);
          try {
            globalShortcut.register(previous.hotkey, toggleQuick);
          } catch {}
        }
        if (loginChanged && !smoke) {
          try {
            app.setLoginItemSettings({
              openAtLogin: previous.autostart,
              path: app.getPath("exe"),
            });
          } catch {}
        }
        throw e;
      }
    }
    case "override": {
      if (w !== main) throw Error("invalid_command");
      if (p?.values && typeof p.values === "object" && p.values.path) {
        if (
          typeof p.values.path !== "string" ||
          !pickedPaths.has(p.values.path)
        )
          throw Error("invalid_override");
      }
      return rpc("override", p);
    }
    case "text-copy":
      if (typeof p !== "string" || p.length > 4 * 1024 * 1024)
        throw Error("invalid_text");
      clipboard.writeText(p);
      return true;
    case "file-action": {
      if (!p || typeof p !== "object" || typeof p.action !== "string")
        throw Error("invalid_command");
      if (p.action === "copy") return copySelection(p.refs);
      if (!["paths", "names", "reveal", "open", "folder"].includes(p.action))
        throw Error("invalid_command");
      // 打开、定位、打开文件夹只针对首项，避免对全选上万项逐个做磁盘核验。
      const refs =
        ["reveal", "open", "folder"].includes(p.action) && Array.isArray(p.refs)
          ? p.refs.slice(0, 1)
          : p.refs;
      const { paths } = await rpc<VerifiedBatch>("files", refs);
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
      const error = await shell.openPath(target);
      if (error) throw Error("open_failed");
      return true;
    }
    case "pick-directory": {
      if (w !== main) throw Error("invalid_command");
      const r = await dialog.showOpenDialog(w, {
        properties: ["openDirectory"],
      });
      return r.canceled ? "" : r.filePaths[0];
    }
    case "pick-file": {
      if (w !== main) throw Error("invalid_command");
      const r = await dialog.showOpenDialog(w, {
        properties: ["openFile"],
        filters: [
          { name: "Documents", extensions: ["pdf", "doc", "docx", "epub"] },
        ],
      });
      const chosen = r.canceled ? "" : r.filePaths[0];
      if (chosen) pickedPaths.add(chosen);
      return chosen;
    }
    case "window":
      if (p === "minimize") w.minimize();
      else if (p === "maximize")
        w.isMaximized() ? w.unmaximize() : w.maximize();
      else if (p === "close") w.close();
      else if (p === "main") showMain();
      else if (p === "hide") w.hide();
      else if (p === "quit") app.quit();
      else throw Error("invalid_command");
      return true;
    case "quick":
      showQuick();
      return true;
    case "open-main-card":
      if (quick && !quick.isDestroyed()) quick.hide();
      showMain();
      if (main && !main.isDestroyed())
        main.webContents.send("zfe:event", { type: "open-card", data: p });
      return true;
    case "pin":
      if (quick && !quick.isDestroyed()) quick.setAlwaysOnTop(!!p);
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
      spawnWorker();
      // 先毫秒级读取设置并注册 IPC，再创建窗口，不阻塞在 2 万篇全盘文件扫描上。
      settings = (await rpc<{ settings: Settings }>("boot-settings")).settings;
      ipcMain.handle("zfe:call", async (e, c, p) => {
        try {
          return { ok: true, value: await call(e, c, p) };
        } catch (error: unknown) {
          return { ok: false, error: safeErrorCode(error) };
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
              icon: dragIcon(),
            });
          else
            broadcast("feedback", {
              kind: "error",
              message: "no_available_files",
            });
        } catch (error: unknown) {
          broadcast("feedback", {
            kind: "error",
            message: safeErrorCode(error),
          });
        }
      });
      main = createWindow(
        () => settings,
        () => quitting,
      );
      quick = createWindow(
        () => settings,
        () => quitting,
        true,
      );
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
        schedulePoll();
      }
      nativeTheme.on("updated", () => {
        invalidatePreferencesCache();
        void preferences(true).then((p) => {
          for (const w of BrowserWindow.getAllWindows())
            applyMaterial(w, p.material);
          broadcast("system", { dark: nativeTheme.shouldUseDarkColors, ...p });
        });
      });
      app.on("activate", showMain);
    })
    .catch((error) => {
      dialog.showErrorBox("Zotero File Explorer", safeErrorCode(error));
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
      if (workerAlive) await rpc("flush", undefined, 10000);
    } catch {
      draining = false;
      broadcast("quit-cancelled", true);
      broadcast("feedback", { kind: "error", message: "draft_flush_error" });
      if (main && !main.isDestroyed()) showMain();
      return;
    }
    // 保存窗口位置失败不应拦截用户退出或误报草稿写入错误。
    try {
      const bounds = main && !main.isDestroyed() && main.getNormalBounds();
      if (bounds && workerAlive) {
        const latest = (await rpc<{ settings: Settings }>("boot-settings"))
          .settings;
        await rpc("settings", { ...latest, windowBounds: bounds }, 3000);
      }
    } catch {}
    quitting = true;
    clearTimeout(timer);
    globalShortcut.unregisterAll();
    closeClipboardHelper();
    tray?.destroy();
    await authWriteChain.catch(() => {});
    await worker?.terminate().catch(() => {});
    app.quit();
  })();
});

app.on("window-all-closed", () => {
  if (!quitting) app.quit();
});
