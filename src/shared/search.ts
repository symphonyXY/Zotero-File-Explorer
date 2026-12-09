// NFKD 去音标、多词 AND、引号短语；支持速览卡全文搜索、阅读状态筛选与高效排序。
import type { Paper, Search } from "./models";

export const MAIN_PAGE_SIZE = 200;
export const QUICK_PAGE_SIZE = 100;
export const SELECTION_PAGE_SIZE = 2000;

const collator = new Intl.Collator(undefined, {
  sensitivity: "base",
  numeric: true,
});

/** 统一大小写与德语/希腊语特殊字符折叠，保证检索匹配一致。 */
export const caseFold = (s: string) =>
  s.toLowerCase().replace(/ß/g, "ss").replace(/ς/g, "σ");

/** 执行 NFKD 归一化并移除组合音标，便于跨语言模糊匹配。 */
export const normalize = (s: string) =>
  caseFold(s.normalize("NFKD")).replace(/\p{M}/gu, "");

/** 将搜索词拆分为引号短语与普通关键词，限制长度防止超长输入拖慢分词。 */
export function tokens(text: string): string[] {
  const bounded = text.length > 1000 ? text.slice(0, 1000) : text;
  const out: string[] = [];
  let current = "",
    quote = "",
    escape = false;
  for (const c of bounded) {
    if (escape) {
      current += c;
      escape = false;
    } else if (c === "\\" && quote !== "'") escape = true;
    else if (quote) {
      if (c === quote) quote = "";
      else current += c;
    } else if (c === '"' || c === "'") quote = c;
    else if (/\s/.test(c)) {
      if (current) {
        out.push(current);
        current = "";
      }
    } else current += c;
  }
  if (quote)
    return bounded.split(/\s+/).filter(Boolean).slice(0, 20).map(normalize);
  if (current) out.push(current);
  return out.slice(0, 20).map(normalize);
}

const CARD_STATES = new Set([
  "card_exists",
  "card_local",
  "card_multiple",
  "card_unavailable",
]);

/** 判断论文是否已拥有本机记忆卡、本地草稿或 Zotero 速览卡。 */
export function paperHasCard(p: Paper): boolean {
  return (
    !!p.hasLocalCard ||
    !!p.hasLocalDraft ||
    CARD_STATES.has(p.cardState)
  );
}

/** 按筛选条件与排序规则过滤并返回有序论文列表。 */
export function orderedPapers(papers: Paper[], f: Search): Paper[] {
  const terms = tokens(f.text);
  const rows = papers.filter((p) => {
    const hasCard = paperHasCard(p);
    if (
      (f.library && p.library !== f.library) ||
      (f.starred && !p.starred) ||
      (f.card && !hasCard)
    )
      return false;
    if (
      f.readingStatus &&
      (p.readingStatus ?? "unread") !== f.readingStatus
    )
      return false;
    if (
      f.needsCard &&
      (hasCard || (!p.starred && !(p.clues && p.clues.length > 0)))
    )
      return false;
    // 星标与记忆筛选视图不隐藏无原件的已星标/待整理文献。
    if (
      f.mode === "all" &&
      !f.starred &&
      !f.needsCard &&
      !p.primary &&
      !hasCard
    )
      return false;
    if (
      ["review", "translated"].includes(f.mode) &&
      !p.attachments.some((a) => a.state === f.mode)
    )
      return false;
    if (
      f.mode === "errors" &&
      !p.attachments.some(
        (a) => a.state !== "excluded" && a.status !== "available",
      )
    )
      return false;
    if (
      f.collection === "__unfiled__"
        ? p.collections.length > 0
        : f.collection && !p.collections.includes(f.collection)
    )
      return false;
    if (f.tag) {
      const hasTag =
        p.tags.includes(f.tag) || (p.cardKeywords?.includes(f.tag) ?? false);
      if (!hasTag) return false;
    }
    if (f.year && p.year !== f.year) return false;
    if (
      f.available &&
      !p.attachments.some(
        (a) => a.state === "original" && a.status === "available",
      )
    )
      return false;
    if (
      f.fileType &&
      !p.attachments.some(
        (a) =>
          a.state === "original" &&
          a.filename.toLowerCase().endsWith(f.fileType),
      )
    )
      return false;
    return terms.every((t) => p.search.includes(t));
  });

  const field = [
    "title",
    "authors",
    "year",
    "doi",
    "filename",
    "type",
    "size",
    "library",
    "status",
    "cardState",
    "dateAdded",
    "dateModified",
    "cardUpdatedAt",
  ].includes(f.sort)
    ? f.sort
    : "title";

  // 论文库 ID 和 8 位条目 Key 均为 ASCII，直接按码元比较，比 3 次 Intl.Collator 快数倍。
  const compareAscii = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
  const numericField = field === "size";
  const asciiField =
    field === "year" ||
    field === "dateAdded" ||
    field === "dateModified" ||
    field === "cardUpdatedAt" ||
    field === "library" ||
    field === "status" ||
    field === "cardState" ||
    field === "type";

  rows.sort((a, b) => {
    const av = a[field as keyof Paper],
      bv = b[field as keyof Paper];
    let delta: number;
    if (numericField) delta = Number(av ?? 0) - Number(bv ?? 0);
    else if (asciiField) delta = compareAscii(String(av ?? ""), String(bv ?? ""));
    else delta = collator.compare(String(av ?? ""), String(bv ?? ""));
    return (
      (f.descending ? -delta : delta) ||
      compareAscii(a.library, b.library) ||
      compareAscii(a.key, b.key)
    );
  });
  return rows;
}

/** 剔除前端无需读取的大文本搜索索引与已排除附件，压缩跨进程传输体积。 */
export function wirePaper(p: Paper): Paper {
  return {
    ...p,
    search: "",
    cards: [],
    attachments: p.attachments.filter((a) => a.state !== "excluded"),
  };
}

/** 同步分页检索封装（用于单元测试与基准对照）。 */
export function searchPapers(papers: Paper[], f: Search) {
  const rows = orderedPapers(papers, f);
  return {
    rows: rows.slice(
      Math.max(0, f.offset),
      Math.max(0, f.offset) + Math.max(1, Math.min(f.limit, 20000)),
    ),
    total: rows.length,
  };
}
