// 元数据采用独立、原子落盘的 JSON；损坏文件保留，绝不静默覆盖。
import fs from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import {
  defaults,
  identity,
  type Settings,
  type Snapshot,
  type Overrides,
  type Draft,
} from "../shared/models";
import { validateApiUrl } from "./local-api";
import { validateRules } from "../shared/classification";
import { validateCardTemplates } from "../shared/cards";
import {
  validateSnapshot,
  validateOverrides,
  validateDrafts,
} from "./storage-schema";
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
    await fs.rename(tmp, filename);
  } catch (error) {
    await fs.unlink(tmp).catch(() => {});
    throw error;
  }
}
export function validateSettings(s: Settings) {
  if (!s || typeof s !== "object") throw Error("invalid_settings");
  validateCardTemplates(s.customCardTemplates);
  validateApiUrl(s.apiUrl);
  validateRules(s.rules);
  if (
    !["zh_CN", "en"].includes(s.language) ||
    !["system", "light", "dark", "eyecare"].includes(s.theme) ||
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
    typeof s.attachmentBase !== "string"
  )
    throw Error("invalid_settings");
  for (const k of ["closeToTray", "autostart", "inspector", "sidebar"] as const)
    if (typeof s[k] !== "boolean") throw Error("invalid_settings");
  if (
    !Array.isArray(s.columns) ||
    !s.columns.includes("title") ||
    s.columns.some((c) => !Object.hasOwn(defaults.columnWidths, c)) ||
    s.sidebarWidth < 180 ||
    !Number.isFinite(s.sidebarWidth) ||
    s.sidebarWidth > 380 ||
    typeof s.defaultCardTemplate !== "string" ||
    !/^(quick|deep|survey|blank|custom-[a-zA-Z0-9-]{1,80})$/.test(
      s.defaultCardTemplate,
    )
  )
    throw Error("invalid_settings");
  for (const v of Object.values(s.columnWidths))
    if (!Number.isFinite(v) || v < 55 || v > 1000)
      throw Error("invalid_settings");
  if (
    !Object.hasOwn(defaults.columnWidths, s.sort) ||
    typeof s.descending !== "boolean"
  )
    throw Error("invalid_settings");
  if (
    s.windowBounds &&
    (!Number.isFinite(s.windowBounds.width) ||
      !Number.isFinite(s.windowBounds.height) ||
      s.windowBounds.width < 600 ||
      s.windowBounds.height < 400 ||
      s.windowBounds.width > 10000 ||
      s.windowBounds.height > 10000)
  )
    throw Error("invalid_settings");
}
export class Store {
  private draftWrites: Promise<void> = Promise.resolve();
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
  warning = "";
  constructor(public directory: string) {}
  async read(
    name: string,
    fallback: any,
    validate: (v: any) => void = () => {},
  ) {
    const filename = path.join(this.directory, name + ".json");
    try {
      const value = JSON.parse(await fs.readFile(filename, "utf8"));
      validate(value);
      return value;
    } catch (e: any) {
      if (e.code !== "ENOENT") {
        await fs.rename(filename, filename + ".invalid-" + Date.now());
        this.warning = "index_recovered";
      }
      return fallback;
    }
  }
  async load() {
    await fs.mkdir(this.directory, { recursive: true });
    this.settings = await this.read("settings", this.settings, (value) => {
      if (!value || typeof value !== "object" || Array.isArray(value))
        throw Error("invalid_settings");
      // Only missing new fields are migrated; malformed values remain errors.
      if (!Object.hasOwn(value, "defaultCardTemplate"))
        value.defaultCardTemplate = defaults.defaultCardTemplate;
      if (!Object.hasOwn(value, "customCardTemplates"))
        value.customCardTemplates = [];
      validateSettings(value);
    });
    this.snapshot = await this.read("index", this.snapshot, validateSnapshot);
    this.overrides = await this.read("overrides", {}, validateOverrides);
    this.stars = new Set(
      await this.read("local-stars", [], (v) => {
        if (!Array.isArray(v) || !v.every((x) => typeof x === "string"))
          throw Error("invalid_stars");
      }),
    );
    this.drafts = await this.read("drafts", {}, validateDrafts);
  }
  async save(name: string, value: unknown) {
    await atomicJson(path.join(this.directory, name + ".json"), value);
  }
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
  async flushDrafts() {
    await this.draftWrites;
  }
  override(item: Parameters<typeof identity>[0]) {
    return this.overrides[identity(item)] ?? {};
  }
  async setSettings(s: Settings) {
    validateSettings(s);
    await this.save("settings", s);
    this.settings = s;
  }
}
