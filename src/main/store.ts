// 原子 JSON 持久化仓库：区分瞬时文件锁与真实损坏，独立保管设置、索引、覆盖、星标、草稿与本机记忆卡。
import fs from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import {
  defaults,
  identity,
  type Settings,
  type Snapshot,
  type Overrides,
  type Draft,
  type LocalCard,
} from "../shared/models";
import { validateApiUrl } from "./local-api";
import { validateRules } from "../shared/classification";
import { validateCardTemplates } from "../shared/cards";
import {
  validateSnapshot,
  validateOverrides,
  validateDrafts,
  validateLocalCards,
} from "./storage-schema";

const TRANSIENT_FS_CODES = new Set(["EPERM", "EBUSY", "EACCES", "EMFILE"]);

/** 独占临时文件 + fsync + 原子替换写入 JSON；遇 Windows 瞬时文件锁自动短暂重试。 */
export async function atomicJson(filename: string, data: unknown) {
  const tmp = filename + "." + randomUUID() + ".tmp";
  await fs.mkdir(path.dirname(filename), { recursive: true });
  const f = await fs.open(tmp, "wx");
  try {
    try {
      await f.writeFile(JSON.stringify(data));
      await f.sync();
    } finally {
      await f.close();
    }
    let lastErr: any;
    for (let attempt = 0; attempt < 4; attempt++) {
      try {
        await fs.rename(tmp, filename);
        return;
      } catch (error: any) {
        lastErr = error;
        // 若目标是目录（如失败恢复测试），rename 会报 EPERM/EISDIR；先确认非目录再重试。
        if (!TRANSIENT_FS_CODES.has(error?.code) || attempt === 3) throw error;
        const targetIsDir = await fs
          .stat(filename)
          .then((s) => s.isDirectory())
          .catch(() => false);
        if (targetIsDir) throw error;
        await delay(30 * (attempt + 1));
      }
    }
    throw lastErr;
  } catch (error) {
    await fs.unlink(tmp).catch(() => {});
    throw error;
  }
}

/** 严格校验设置对象并返回仅包含白名单字段的规范化副本，防止多余字段或畸形结构写入磁盘。 */
export function validateSettings(s: Settings): Settings {
  if (!s || typeof s !== "object" || Array.isArray(s))
    throw Error("invalid_settings");
  validateCardTemplates(s.customCardTemplates);
  const normalizedApiUrl = validateApiUrl(s.apiUrl);
  validateRules(s.rules);
  const palette = s.palette ?? defaults.palette!;
  const viewMode = s.viewMode ?? defaults.viewMode!;
  const inspectorWidth = s.inspectorWidth ?? defaults.inspectorWidth!;
  if (
    !["zh_CN", "en"].includes(s.language) ||
    !["system", "light", "dark", "eyecare"].includes(s.theme) ||
    !["blue", "indigo", "teal", "graphite"].includes(palette) ||
    !["memory", "table"].includes(viewMode) ||
    !Number.isFinite(inspectorWidth) ||
    inspectorWidth < 280 ||
    inspectorWidth > 540 ||
    !["full", "reduced", "off"].includes(s.motion) ||
    !Number.isFinite(s.glass) ||
    s.glass < 0 ||
    s.glass > 100 ||
    s.speed < 0.5 ||
    s.speed > 2 ||
    !Number.isFinite(s.speed) ||
    !Number.isInteger(s.pollSeconds) ||
    s.pollSeconds < 15 ||
    s.pollSeconds > 86400 ||
    typeof s.hotkey !== "string" ||
    s.hotkey.length > 100 ||
    typeof s.dataDirectory !== "string" ||
    s.dataDirectory.length > 1024 ||
    s.dataDirectory.includes("\0") ||
    typeof s.attachmentBase !== "string" ||
    s.attachmentBase.length > 1024 ||
    s.attachmentBase.includes("\0")
  )
    throw Error("invalid_settings");
  for (const k of ["closeToTray", "autostart", "inspector", "sidebar"] as const)
    if (typeof s[k] !== "boolean") throw Error("invalid_settings");
  const columnsVersion = s.columnsVersion ?? defaults.columnsVersion!;
  if (
    !Array.isArray(s.columns) ||
    s.columns.length > 20 ||
    !s.columns.includes("title") ||
    s.columns.some((c) => !Object.hasOwn(defaults.columnWidths, c)) ||
    (columnsVersion !== 1 && columnsVersion !== 2) ||
    s.sidebarWidth < 180 ||
    !Number.isFinite(s.sidebarWidth) ||
    s.sidebarWidth > 380 ||
    typeof s.defaultCardTemplate !== "string" ||
    !/^(quick|deep|survey|blank|custom-[a-zA-Z0-9-]{1,80})$/.test(
      s.defaultCardTemplate,
    )
  )
    throw Error("invalid_settings");
  if (
    !s.columnWidths ||
    typeof s.columnWidths !== "object" ||
    Array.isArray(s.columnWidths)
  )
    throw Error("invalid_settings");
  const cleanWidths: { [key: string]: number } = {};
  for (const [k, v] of Object.entries(s.columnWidths)) {
    if (
      !Object.hasOwn(defaults.columnWidths, k) ||
      typeof v !== "number" ||
      !Number.isFinite(v) ||
      v < 55 ||
      v > 1400
    )
      throw Error("invalid_settings");
    cleanWidths[k] = v;
  }
  const validSorts = [
    ...Object.keys(defaults.columnWidths),
    "dateAdded",
    "dateModified",
    "cardUpdatedAt",
  ];
  if (!validSorts.includes(s.sort) || typeof s.descending !== "boolean")
    throw Error("invalid_settings");
  let bounds: Settings["windowBounds"];
  if (s.windowBounds !== undefined) {
    const b = s.windowBounds;
    if (
      !b ||
      typeof b !== "object" ||
      Array.isArray(b) ||
      !Number.isFinite(b.width) ||
      !Number.isFinite(b.height) ||
      b.width < 600 ||
      b.height < 400 ||
      b.width > 10000 ||
      b.height > 10000 ||
      (b.x !== undefined &&
        (!Number.isFinite(b.x) || b.x < -32000 || b.x > 32000)) ||
      (b.y !== undefined &&
        (!Number.isFinite(b.y) || b.y < -32000 || b.y > 32000))
    )
      throw Error("invalid_settings");
    bounds = {
      width: Math.round(b.width),
      height: Math.round(b.height),
      ...(b.x !== undefined ? { x: Math.round(b.x) } : {}),
      ...(b.y !== undefined ? { y: Math.round(b.y) } : {}),
    };
  }
  return {
    language: s.language,
    theme: s.theme,
    palette,
    viewMode,
    inspectorWidth: Math.round(inspectorWidth),
    glass: s.glass,
    motion: s.motion,
    speed: s.speed,
    apiUrl: normalizedApiUrl,
    dataDirectory: s.dataDirectory,
    attachmentBase: s.attachmentBase,
    pollSeconds: s.pollSeconds,
    hotkey: s.hotkey,
    closeToTray: s.closeToTray,
    autostart: s.autostart,
    inspector: s.inspector,
    sidebar: s.sidebar,
    sidebarWidth: Math.round(s.sidebarWidth),
    sort: s.sort,
    descending: s.descending,
    columns: [...new Set(s.columns)],
    columnsVersion,
    columnWidths: { ...defaults.columnWidths, ...cleanWidths },
    rules: s.rules.map((r) => ({
      name: r.name,
      pattern: r.pattern,
      state: r.state,
      target: r.target,
      enabled: r.enabled,
    })),
    defaultCardTemplate: s.defaultCardTemplate,
    customCardTemplates: s.customCardTemplates.map((t) => ({
      id: t.id,
      name: t.name,
      content: t.content,
    })),
    ...(bounds ? { windowBounds: bounds } : {}),
  };
}

export class Store {
  private draftWrites: Promise<void> = Promise.resolve();
  private cardWrites: Promise<void> = Promise.resolve();
  settings: Settings = structuredClone(defaults);
  snapshot: Snapshot = {
    instance: "",
    libraries: [],
    collections: [],
    records: {},
    lastSync: "",
  };
  overrides: Overrides = {};
  stars = new Set<string>();
  drafts: { [id: string]: Draft } = {};
  cards: { [id: string]: LocalCard } = {};
  warning = "";

  constructor(public directory: string) {}

  /** 安全读取 JSON 文件：瞬时锁短暂重试，仅在语法或结构损坏时隔离原文件为 .invalid-*。 */
  async read<T>(
    name: string,
    fallback: T,
    validate: (v: any) => any = (v) => v,
  ): Promise<T> {
    const filename = path.join(this.directory, name + ".json");
    let raw = "";
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        raw = await fs.readFile(filename, "utf8");
        break;
      } catch (e: any) {
        if (e.code === "ENOENT") return fallback;
        if (TRANSIENT_FS_CODES.has(e.code) && attempt < 2) {
          await delay(40 * (attempt + 1));
          continue;
        }
        // 非 JSON 损坏的系统瞬时读取失败不直接重命名销毁健康用户文件。
        if (TRANSIENT_FS_CODES.has(e.code)) {
          this.warning = "index_recovered";
          return fallback;
        }
        throw e;
      }
    }
    try {
      const value = JSON.parse(raw);
      const validated = validate(value);
      return (validated === undefined ? value : validated) as T;
    } catch {
      await fs
        .rename(filename, filename + ".invalid-" + Date.now())
        .catch(() => {});
      this.warning = "index_recovered";
      return fallback;
    }
  }

  /** 启动时仅快速加载 settings.json，供主进程无阻塞创建窗口。 */
  async loadSettingsOnly() {
    await fs.mkdir(this.directory, { recursive: true });
    this.settings = await this.read("settings", this.settings, (value) => {
      if (!value || typeof value !== "object" || Array.isArray(value))
        throw Error("invalid_settings");
      // 仅对缺失的新版本可选字段自动补齐默认值；已存在但格式非法的值仍视为损坏。
      if (!Object.hasOwn(value, "defaultCardTemplate"))
        value.defaultCardTemplate = defaults.defaultCardTemplate;
      if (!Object.hasOwn(value, "customCardTemplates"))
        value.customCardTemplates = [];
      if (!Object.hasOwn(value, "palette")) value.palette = defaults.palette;
      if (!Object.hasOwn(value, "viewMode") || value.viewMode === "memory")
        value.viewMode = "table";
      if (!Object.hasOwn(value, "inspectorWidth"))
        value.inspectorWidth = defaults.inspectorWidth;
      if (!Object.hasOwn(value, "columnsVersion")) {
        // 仅对未改过列的旧版默认 5 列配置升级为精简 3 列，保留用户自定义列选择。
        if (
          Array.isArray(value.columns) &&
          value.columns.join(",") === "title,authors,year,status,cardState"
        ) {
          value.columns = [...defaults.columns];
          if (value.columnWidths && typeof value.columnWidths === "object") {
            if (value.columnWidths.title === 360 || value.columnWidths.title === 320)
              value.columnWidths.title = defaults.columnWidths.title;
            if (value.columnWidths.status === 110)
              value.columnWidths.status = defaults.columnWidths.status;
            if (value.columnWidths.cardState === 110)
              value.columnWidths.cardState = defaults.columnWidths.cardState;
          }
        }
        value.columnsVersion = defaults.columnsVersion;
      }
      return validateSettings(value);
    });
  }

  /** 加载全部独立持久化文件（设置、索引快照、覆盖、星标、草稿与本机记忆卡）。 */
  async load() {
    await this.loadSettingsOnly();
    this.snapshot = await this.read("index", this.snapshot, validateSnapshot);
    this.overrides = await this.read("overrides", {}, validateOverrides);
    this.stars = new Set(
      await this.read("local-stars", [], (v) => {
        if (!Array.isArray(v) || !v.every((x) => typeof x === "string"))
          throw Error("invalid_stars");
      }),
    );
    this.drafts = await this.read("drafts", {}, validateDrafts);
    this.cards = await this.read("cards", {}, validateLocalCards);
  }

  async save(name: string, value: unknown) {
    await atomicJson(path.join(this.directory, name + ".json"), value);
  }

  /** 串行替换草稿文件，确保并发编辑不同论文互不覆盖，且不会误删更新的正文。 */
  async setDraft(id: string, draft: Draft | null, expectedText?: string) {
    const operation = this.draftWrites
      .catch(() => {})
      .then(async () => {
        if (
          draft === null &&
          expectedText !== undefined &&
          this.drafts[id]?.text !== expectedText
        )
          return;
        const next = { ...this.drafts };
        if (draft === null) delete next[id];
        else next[id] = draft;
        await this.save("drafts", next);
        this.drafts = next;
      });
    this.draftWrites = operation;
    await operation;
  }

  /** 串行原子落盘本机记忆卡知识库 cards.json。 */
  async setLocalCard(id: string, card: LocalCard | null) {
    const operation = this.cardWrites
      .catch(() => {})
      .then(async () => {
        const next = { ...this.cards };
        if (card === null) delete next[id];
        else next[id] = card;
        await this.save("cards", next);
        this.cards = next;
      });
    this.cardWrites = operation;
    await operation;
  }

  /** 等待所有正在落盘的草稿与记忆卡写完，不受更早已被调用方处理的失败状态污染。 */
  async flushDrafts() {
    await Promise.all([
      this.draftWrites.catch(() => {}),
      this.cardWrites.catch(() => {}),
    ]);
  }

  override(item: Parameters<typeof identity>[0]) {
    return this.overrides[identity(item)] ?? {};
  }

  async setSettings(s: Settings) {
    const clean = validateSettings(s);
    await this.save("settings", clean);
    this.settings = clean;
  }
}
