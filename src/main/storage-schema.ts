// 持久化文件结构校验：确保索引、覆盖、草稿和本机记忆卡在进入运行态前均合法。
import type { LocalCard } from "../shared/models";

const OPTIONAL_RECORD_STRINGS = [
  "abstract",
  "venue",
  "dateAdded",
  "dateModified",
  "noteText",
  "annotationText",
  "annotationComment",
  "annotationColor",
  "annotationPage",
] as const;

/** 校验索引快照 index.json 的完整结构（兼容扩展摘要、期刊与高亮字段）。 */
export function validateSnapshot(v: any) {
  if (
    !v ||
    typeof v.instance !== "string" ||
    typeof v.lastSync !== "string" ||
    !Array.isArray(v.libraries) ||
    !Array.isArray(v.collections) ||
    !v.records ||
    typeof v.records !== "object" ||
    Array.isArray(v.records)
  )
    throw Error("invalid_index");
  for (const l of v.libraries)
    if (
      !l ||
      !["id", "name", "prefix"].every((k) => typeof l[k] === "string") ||
      !Number.isSafeInteger(l.version)
    )
      throw Error("invalid_index");
  for (const c of v.collections)
    if (
      !c ||
      !["key", "name", "parent", "library"].every(
        (k) => typeof c[k] === "string",
      )
    )
      throw Error("invalid_index");
  for (const records of Object.values(v.records)) {
    if (!Array.isArray(records)) throw Error("invalid_index");
    for (const r of records) {
      if (
        !r ||
        !/^[A-Za-z0-9]{8}$/.test(r.key) ||
        ![
          "kind",
          "parent",
          "title",
          "authors",
          "year",
          "doi",
          "filename",
          "path",
          "pathError",
          "linkMode",
          "contentType",
        ].every((k) => typeof r[k] === "string") ||
        !["tags", "collections"].every(
          (k) =>
            Array.isArray(r[k]) &&
            r[k].every((x: any) => typeof x === "string"),
        ) ||
        !Number.isSafeInteger(r.version) ||
        typeof r.cardMarker !== "boolean" ||
        OPTIONAL_RECORD_STRINGS.some(
          (k) => r[k] !== undefined && typeof r[k] !== "string",
        )
      )
        throw Error("invalid_index");
    }
  }
}

/** 校验手动分类/路径覆盖表 overrides.json。 */
export function validateOverrides(v: any) {
  if (!v || Array.isArray(v) || typeof v !== "object")
    throw Error("invalid_overrides");
  for (const [id, value] of Object.entries(v)) {
    const key = JSON.parse(id),
      entry = value as any;
    if (
      !Array.isArray(key) ||
      key.length !== 3 ||
      !key.every((x) => typeof x === "string") ||
      !entry ||
      typeof entry !== "object" ||
      Array.isArray(entry) ||
      Object.keys(entry).some(
        (k) => !["state", "path", "primary"].includes(k),
      ) ||
      Object.values(entry).some((x) => typeof x !== "string") ||
      (entry.state &&
        !["original", "translated", "review"].includes(entry.state))
    )
      throw Error("invalid_overrides");
  }
}

/** 校验全部未同步草稿映射 drafts.json。 */
export function validateDrafts(v: any) {
  if (!v || Array.isArray(v) || typeof v !== "object")
    throw Error("invalid_drafts");
  for (const draft of Object.values(v)) validateDraft(draft);
}

/** 校验单条速览卡草稿字段与 4 MiB 体积上限。 */
export function validateDraft(d: any) {
  if (
    !d ||
    typeof d.text !== "string" ||
    Buffer.byteLength(d.text) > 4 * 1024 * 1024 ||
    typeof d.baseMd5 !== "string" ||
    !/^[A-Z0-9]{8}$/.test(d.attachment) ||
    typeof d.creating !== "boolean" ||
    !Array.isArray(d.confirmedKeys) ||
    !d.confirmedKeys.every(
      (k: any) => typeof k === "string" && /^[A-Z0-9]{8}$/.test(k),
    )
  )
    throw Error("invalid_draft");
}

/** 校验全部本机优先记忆卡映射 cards.json。 */
export function validateLocalCards(v: any) {
  if (!v || Array.isArray(v) || typeof v !== "object")
    throw Error("invalid_cards");
  for (const [id, card] of Object.entries(v)) {
    const key = JSON.parse(id);
    if (
      !Array.isArray(key) ||
      key.length !== 3 ||
      !key.every((x) => typeof x === "string")
    )
      throw Error("invalid_cards");
    validateLocalCard(card);
  }
}

/** 校验单张本机记忆卡结构与体积上限。 */
export function validateLocalCard(c: any): asserts c is LocalCard {
  if (
    !c ||
    typeof c !== "object" ||
    Array.isArray(c) ||
    typeof c.text !== "string" ||
    Buffer.byteLength(c.text) > 4 * 1024 * 1024 ||
    typeof c.tldr !== "string" ||
    c.tldr.length > 500 ||
    !["unread", "skimmed", "deep"].includes(c.readingStatus) ||
    !Number.isInteger(c.importance) ||
    c.importance < 0 ||
    c.importance > 5 ||
    !Array.isArray(c.keywords) ||
    c.keywords.length > 12 ||
    !c.keywords.every((k: any) => typeof k === "string" && k.length <= 60) ||
    typeof c.updatedAt !== "string" ||
    (c.syncedAt !== undefined && typeof c.syncedAt !== "string") ||
    (c.syncedMd5 !== undefined && typeof c.syncedMd5 !== "string") ||
    (c.attachment !== undefined &&
      (typeof c.attachment !== "string" ||
        (c.attachment !== "" && !/^[A-Z0-9]{8}$/.test(c.attachment))))
  )
    throw Error("invalid_card");
}
