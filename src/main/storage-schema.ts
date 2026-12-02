// 持久化文件在进入投影/编辑器前验证结构，损坏文件由 Store 留存。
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
        typeof r.cardMarker !== "boolean"
      )
        throw Error("invalid_index");
    }
  }
}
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
export function validateDrafts(v: any) {
  if (!v || Array.isArray(v) || typeof v !== "object")
    throw Error("invalid_drafts");
  for (const draft of Object.values(v)) validateDraft(draft);
}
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
