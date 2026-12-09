// 跨进程共享领域模型：文献身份始终包含实例、库与条目，支持本机记忆卡与 Zotero 线索。
import type { CardTemplate } from "./cards";

export type State = "original" | "translated" | "review" | "excluded";
export type ReadingStatus = "unread" | "skimmed" | "deep";
export type AccentPalette = "blue" | "indigo" | "teal" | "graphite";
export type ViewMode = "memory" | "table";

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

export interface ZoteroClue {
  kind: "note" | "annotation";
  key: string;
  text: string;
  comment?: string;
  color?: string;
  page?: string;
}

export interface LocalCard {
  text: string;
  tldr: string;
  readingStatus: ReadingStatus;
  importance: number;
  keywords: string[];
  updatedAt: string;
  syncedAt?: string;
  syncedMd5?: string;
  attachment?: string;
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
  // 扩展只读文献线索（旧快照缺省自动兼容）
  abstract?: string;
  venue?: string;
  dateAdded?: string;
  dateModified?: string;
  noteText?: string;
  annotationText?: string;
  annotationComment?: string;
  annotationColor?: string;
  annotationPage?: string;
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
  // 文献线索与本机记忆卡摘要字段
  itemType?: string;
  abstract?: string;
  venue?: string;
  dateAdded?: string;
  dateModified?: string;
  clues?: ZoteroClue[];
  tldr?: string;
  readingStatus?: ReadingStatus;
  importance?: number;
  cardKeywords?: string[];
  cardUpdatedAt?: string;
  cardSynced?: boolean;
  hasLocalCard?: boolean;
  hasLocalDraft?: boolean;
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
  readingStatus?: "" | ReadingStatus;
  needsCard?: boolean;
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
  readingStatus: "",
  needsCard: false,
};

export interface Settings {
  language: "zh_CN" | "en";
  theme: "system" | "light" | "dark" | "eyecare";
  palette?: AccentPalette;
  viewMode?: ViewMode;
  inspectorWidth?: number;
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
  columnsVersion?: number;
  columnWidths: { [key: string]: number };
  rules: Rule[];
  defaultCardTemplate: string;
  customCardTemplates: CardTemplate[];
  windowBounds?: { width: number; height: number; x?: number; y?: number };
}

export const defaults: Settings = {
  language: "zh_CN",
  theme: "system",
  palette: "blue",
  viewMode: "table",
  inspectorWidth: 368,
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
  columns: ["title", "status", "cardState"],
  columnsVersion: 2,
  columnWidths: {
    title: 560,
    authors: 180,
    year: 75,
    status: 96,
    cardState: 120,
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

/** 紧凑表格各列最小宽度（像素）：保证状态与速览卡片列刚好完整显示全部徽章与表头文字。 */
export function columnMinWidth(column: string, language: string = "zh_CN"): number {
  const en = language === "en";
  switch (column) {
    case "title":
      return 220;
    case "status":
      return en ? 132 : 92;
    case "cardState":
      return en ? 144 : 118;
    case "year":
      return 70;
    case "type":
      return 68;
    case "size":
      return 86;
    default:
      return 96;
  }
}

export interface Draft {
  attachment: string;
  baseMd5: string;
  text: string;
  creating: boolean;
  confirmedKeys: string[];
}

export interface CardSession {
  target: Identity;
  draft: Draft | null;
  candidates: RecordItem[];
  restored: boolean;
  localCard?: LocalCard | null;
  canSyncZotero?: boolean;
  zoteroReason?: string;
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

/** 将文献身份序列化为稳定的唯一键，确保跨实例与跨库同 Key 绝不混淆。 */
export const identity = (item: Identity) =>
  JSON.stringify([item.instance, item.library, item.key]);

/** 判断两个文献身份是否完全一致。 */
export const sameIdentity = (a: Identity, b: Identity) =>
  identity(a) === identity(b);

/** 纯文本化清洗 Zotero 笔记 HTML，不执行任何标签并限制最大长度。 */
export function stripHtmlToText(raw: string, maxLength = 4000): string {
  if (!raw) return "";
  const cleaned = raw
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<(?:br|\/p|\/div|\/li|\/h[1-6]|\/tr)\b[^>]*>/gi, "\n")
    .replace(/<li\b[^>]*>/gi, "• ")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return cleaned.length > maxLength ? cleaned.slice(0, maxLength) + "…" : cleaned;
}

/** 解析 Zotero 本机 API 单条记录，提取标题、作者、摘要、期刊会议及高亮笔记线索。 */
export function parseRecord(raw: any): RecordItem {
  const d = raw.data ?? raw,
    key = String(d.key ?? raw.key ?? "");
  if (!/^[A-Za-z0-9]{8}$/.test(key)) throw Error("invalid_key");
  const kind = String(d.itemType ?? "");
  const venue = String(
    d.publicationTitle ||
      d.proceedingsTitle ||
      d.conferenceName ||
      d.bookTitle ||
      d.blogTitle ||
      d.websiteTitle ||
      d.university ||
      d.publisher ||
      "",
  ).trim();
  const abstract =
    typeof d.abstractNote === "string"
      ? d.abstractNote.trim().slice(0, 6000)
      : "";
  const noteText =
    kind === "note" && typeof d.note === "string"
      ? stripHtmlToText(d.note, 4000)
      : "";
  const annotationText =
    kind === "annotation" && typeof d.annotationText === "string"
      ? d.annotationText.trim().slice(0, 2000)
      : "";
  const annotationComment =
    kind === "annotation" && typeof d.annotationComment === "string"
      ? d.annotationComment.trim().slice(0, 2000)
      : "";
  const annotationColor =
    kind === "annotation" && typeof d.annotationColor === "string"
      ? d.annotationColor.trim().slice(0, 32)
      : "";
  const annotationPage =
    kind === "annotation" && typeof d.annotationPageLabel === "string"
      ? d.annotationPageLabel.trim().slice(0, 32)
      : "";
  return {
    key,
    kind,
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
    collections: Array.isArray(d.collections)
      ? d.collections.filter((x: any) => typeof x === "string")
      : [],
    filename: String(d.filename ?? ""),
    path: String(d.path ?? ""),
    pathError: "",
    linkMode: String(d.linkMode ?? ""),
    contentType: String(d.contentType ?? ""),
    version: Number(d.version ?? raw.version ?? 0),
    cardMarker: false,
    ...(abstract ? { abstract } : {}),
    ...(venue ? { venue } : {}),
    ...(typeof d.dateAdded === "string" && d.dateAdded
      ? { dateAdded: d.dateAdded }
      : {}),
    ...(typeof d.dateModified === "string" && d.dateModified
      ? { dateModified: d.dateModified }
      : {}),
    ...(noteText ? { noteText } : {}),
    ...(annotationText ? { annotationText } : {}),
    ...(annotationComment ? { annotationComment } : {}),
    ...(annotationColor ? { annotationColor } : {}),
    ...(annotationPage ? { annotationPage } : {}),
  };
}
