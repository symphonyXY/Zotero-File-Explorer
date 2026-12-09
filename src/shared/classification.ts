// 保守识别 pdf2zh/babeldoc：有歧义的旧后缀留给用户确认。
import type { Attachment, RecordItem, Rule, State } from "./models";
import { caseFold } from "./search";
const product =
  /^(.+?)([.\-])((?:LR_|TB_)?dual|mono|mono-cut|dual-cut|crop-compare|single-compare|compare|cut)\.pdf$/i;
const titleMarker = /(?:pdf2zh|pdf2zh_next|babeldoc|双语对照|译文|翻译结果)/i;
export const basename = (path: string) =>
  path.replaceAll("\\", "/").split("/").at(-1) ?? "";
export const extension = (path: string) =>
  basename(path)
    .match(/\.[^.]+$/)?.[0]
    .toLowerCase() ?? "";
export const supported = (filename: string) =>
  [".pdf", ".doc", ".docx", ".epub"].includes(extension(filename));
export function validateRules(rules: Rule[]) {
  if (!Array.isArray(rules) || rules.length > 200)
    throw Error("invalid_settings");
  for (const r of rules)
    if (
      !r ||
      !["original", "translated", "review"].includes(r.state) ||
      !["filename", "title"].includes(r.target) ||
      typeof r.pattern !== "string" ||
      r.pattern.length < 1 ||
      r.pattern.length > 256 ||
      typeof r.name !== "string" ||
      r.name.length > 120 ||
      typeof r.enabled !== "boolean"
    )
      throw Error("invalid_settings");
}
export function globMatch(value: string, pattern: string) {
  // 逐字符通配符 DP，避免恶意 * 模式形成回溯正则。
  const a = Array.from(caseFold(value)),
    b = Array.from(caseFold(pattern));
  const parts: ("*" | ((char: string) => boolean))[] = [];
  for (let i = 0; i < b.length; i++) {
    const ch = b[i];
    if (ch === "*") {
      parts.push("*");
      continue;
    }
    if (ch === "?") {
      parts.push(() => true);
      continue;
    }
    if (ch === "[") {
      let j = i + 1;
      if (b[j] === "!") j++;
      if (b[j] === "]") j++;
      while (j < b.length && b[j] !== "]") j++;
      if (j < b.length) {
        let body = b.slice(i + 1, j),
          negate = body[0] === "!";
        if (negate) body = body.slice(1);
        const ranges: [string, string][] = [];
        for (let k = 0; k < body.length; k++) {
          if (body[k + 1] === "-" && k + 2 < body.length) {
            ranges.push([body[k], body[k + 2]]);
            k += 2;
          } else ranges.push([body[k], body[k]]);
        }
        parts.push(
          (char) =>
            ranges.some(([low, high]) => char >= low && char <= high) !==
            negate,
        );
        i = j;
        continue;
      }
    }
    parts.push((char) => char === ch);
  }
  let prev = new Uint8Array(a.length + 1);
  prev[0] = 1;
  for (const ch of parts) {
    const next = new Uint8Array(a.length + 1);
    next[0] = ch === "*" ? prev[0] : 0;
    for (let j = 1; j <= a.length; j++)
      next[j] =
        ch === "*" ? prev[j] || next[j - 1] : ch(a[j - 1]) ? prev[j - 1] : 0;
    prev = next;
  }
  return !!prev[a.length];
}
export function classify(
  item: RecordItem,
  siblings: RecordItem[] = [],
  rules: Rule[] = [],
  manual = "",
): [State, string] {
  const name =
    item.path && !/^(storage:|attachments:)/.test(item.path)
      ? basename(item.path)
      : item.filename;
  if (!supported(name) || item.linkMode === "linked_url")
    return ["excluded", "unsupported_type"];
  if (["original", "translated", "review"].includes(manual))
    return [manual as State, "manual"];
  for (const r of rules)
    if (r.enabled && globMatch(item[r.target], r.pattern))
      return [r.state, "rule:" + r.name];
  const m = name.match(product),
    evidence = titleMarker.test(item.title);
  if (m) {
    const base = m[1],
      stripped = base.replace(/^[a-f0-9]{10}-/i, "");
    const sibling = siblings.some(
      (s) =>
        s.key !== item.key &&
        [base.toLowerCase(), stripped.toLowerCase()].includes(
          s.filename.replace(/\.[^.]+$/, "").toLowerCase(),
        ),
    );
    return sibling || evidence || (m[2] === "." && m[3].toLowerCase() !== "cut")
      ? ["translated", "pdf2zh_suffix:" + m[3].toLowerCase()]
      : ["review", "ambiguous_suffix:" + m[3].toLowerCase()];
  }
  return evidence
    ? ["review", "translation_title"]
    : ["original", "supported_no_product_marker"];
}

const ATTACHMENT_STATE_RANK: Record<State, number> = {
  original: 0,
  review: 1,
  translated: 2,
  excluded: 3,
};

/** 附件展示排序：所有原始附件始终排在最上方（主附件置顶、PDF 优先），随后为待确认与翻译产物。 */
export function sortAttachments(
  attachments: readonly Attachment[],
  primaryKey = "",
): Attachment[] {
  return [...attachments].sort(
    (a, b) =>
      ATTACHMENT_STATE_RANK[a.state] - ATTACHMENT_STATE_RANK[b.state] ||
      Number(b.key === primaryKey) - Number(a.key === primaryKey) ||
      Number(extension(a.filename) !== ".pdf") -
        Number(extension(b.filename) !== ".pdf") ||
      caseFold(a.filename).localeCompare(caseFold(b.filename)) ||
      a.key.localeCompare(b.key),
  );
}
