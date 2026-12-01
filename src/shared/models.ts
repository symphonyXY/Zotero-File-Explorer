// 跨进程只传普通数据；文献身份始终包含实例、库、条目。
import type { CardTemplate } from "./cards";
export type State = "original" | "translated" | "review" | "excluded";
export interface Rule {
  name: string;
  pattern: string;
  state: Exclude<State, "excluded">;
  target: "filename" | "title";
  enabled: boolean;
}
export interface Identity {
  instance: string;
  library: string;
  key: string;
}
export interface Library {
  id: string;
  name: string;
  prefix: string;
  version: number;
}
export interface Collection {
  key: string;
  name: string;
  parent: string;
  library: string;
}
export interface RecordItem {
  key: string;
  kind: string;
  parent: string;
  title: string;
  authors: string;
  year: string;
  doi: string;
  tags: string[];
  collections: string[];
  filename: string;
  path: string;
  pathError: string;
  linkMode: string;
  contentType: string;
  version: number;
  cardMarker: boolean;
}
export interface Attachment extends Identity {
  parent: string;
  filename: string;
  title: string;
  path: string;
  state: State;
  reason: string;
  status: string;
  size: number;
}
export interface Paper extends Identity {
  title: string;
  authors: string;
  year: string;
  doi: string;
  tags: string[];
  collections: string[];
  attachments: Attachment[];
  cards: RecordItem[];
  primary: string;
  status: string;
  cardState: string;
  starred: boolean;
  search: string;
  filename: string;
  size: number;
  type: string;
}
export interface Search {
  text: string;
  library: string;
  collection: string;
  mode: string;
  available: boolean;
  card: boolean;
  starred: boolean;
  tag: string;
  year: string;
  fileType: string;
  sort: string;
  descending: boolean;
  offset: number;
  limit: number;
}
export const emptySearch: Search = {
  text: "",
  library: "",
  collection: "",
  mode: "all",
  available: false,
  card: false,
  starred: false,
  tag: "",
  year: "",
  fileType: "",
  sort: "title",
  descending: false,
  offset: 0,
  limit: 500,
};
export interface Settings {
  language: "zh_CN" | "en";
  theme: "system" | "light" | "dark" | "eyecare";
  glass: number;
  motion: "full" | "reduced" | "off";
  speed: number;
  apiUrl: string;
  dataDirectory: string;
  attachmentBase: string;
  pollSeconds: number;
  hotkey: string;
  closeToTray: boolean;
  autostart: boolean;
  inspector: boolean;
  sidebar: boolean;
  sidebarWidth: number;
  sort: string;
  descending: boolean;
  columns: string[];
  columnWidths: { [key: string]: number };
  rules: Rule[];
  defaultCardTemplate: string;
  customCardTemplates: CardTemplate[];
  windowBounds?: { width: number; height: number; x?: number; y?: number };
}
export const defaults: Settings = {
  language: "zh_CN",
  theme: "system",
  glass: 50,
  motion: "full",
  speed: 1,
  apiUrl: "http://127.0.0.1:23119/api/",
  dataDirectory: "",
  attachmentBase: "",
  pollSeconds: 60,
  hotkey: "Ctrl+Alt+Z",
  closeToTray: true,
  autostart: false,
  inspector: true,
  sidebar: true,
  sidebarWidth: 256,
  sort: "title",
  descending: false,
  columns: ["title", "authors", "year", "status", "cardState"],
  columnWidths: {
    title: 360,
    authors: 180,
    year: 75,
    status: 110,
    cardState: 110,
    doi: 180,
    filename: 250,
    type: 70,
    size: 90,
    library: 90,
  },
  rules: [],
  defaultCardTemplate: "quick",
  customCardTemplates: [],
};
export interface Draft {
  attachment: string;
  baseMd5: string;
  text: string;
  creating: boolean;
  confirmedKeys: string[];
}
export interface CardSession {
  target: Identity;
  draft: Draft;
  candidates: RecordItem[];
  restored: boolean;
}
export interface Meta {
  instance: string;
  libraries: Library[];
  collections: Collection[];
  count: number;
  lastSync: string;
  warning: string;
}
export interface Feedback {
  kind: "idle" | "busy" | "success" | "error";
  message: string;
  detail?: string;
  retry?: "sync" | "save" | "search" | "copy";
  progress?: number;
}
export interface Snapshot {
  instance: string;
  libraries: Library[];
  collections: Collection[];
  records: { [library: string]: RecordItem[] };
  lastSync: string;
}
export interface Overrides {
  [id: string]: { state?: State; path?: string; primary?: string };
}
export const identity = (item: Identity) =>
  JSON.stringify([item.instance, item.library, item.key]);
export const sameIdentity = (a: Identity, b: Identity) =>
  identity(a) === identity(b);
export function parseRecord(raw: any): RecordItem {
  const d = raw.data ?? raw,
    key = String(d.key ?? raw.key ?? "");
  if (!/^[A-Za-z0-9]{8}$/.test(key)) throw Error("invalid_key");
  return {
    key,
    kind: String(d.itemType ?? ""),
    parent: String(d.parentItem || ""),
    title: String(d.title ?? ""),
    authors: (d.creators ?? [])
      .map(
        (c: any) =>
          c.name || [c.firstName, c.lastName].filter(Boolean).join(" "),
      )
      .join("; "),
    year: String(d.date ?? "").match(/\b(\d{4})\b/)?.[1] ?? "",
    doi: String(d.DOI ?? ""),
    tags: (d.tags ?? [])
      .filter((t: any) => typeof t.tag === "string")
      .map((t: any) => t.tag),
    collections: d.collections ?? [],
    filename: String(d.filename ?? ""),
    path: String(d.path ?? ""),
    pathError: "",
    linkMode: String(d.linkMode ?? ""),
    contentType: String(d.contentType ?? ""),
    version: Number(d.version ?? raw.version ?? 0),
    cardMarker: false,
  };
}
