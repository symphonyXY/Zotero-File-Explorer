// NFKD 去音标、多词 AND、引号短语。精确标签与分类独立过滤。
import type { Paper, Search } from "./models";
const collator = new Intl.Collator(undefined, {
  sensitivity: "base",
  numeric: true,
});
export const caseFold = (s: string) =>
  s.toLowerCase().replace(/ß/g, "ss").replace(/ς/g, "σ");
export const normalize = (s: string) =>
  caseFold(s.normalize("NFKD")).replace(/\p{M}/gu, "");
export function tokens(text: string): string[] {
  const out: string[] = [];
  let current = "",
    quote = "",
    escape = false;
  for (const c of text) {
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
    return text.split(/\s+/).filter(Boolean).slice(0, 20).map(normalize);
  if (current) out.push(current);
  return out.slice(0, 20).map(normalize);
}
export function searchPapers(
  papers: Paper[],
  f: Search,
): { rows: Paper[]; total: number } {
  const terms = tokens(f.text),
    states = ["card_exists", "card_multiple", "card_unavailable"];
  const rows = papers.filter((p) => {
    if (
      (f.library && p.library !== f.library) ||
      (f.starred && !p.starred) ||
      (f.card && !states.includes(p.cardState))
    )
      return false;
    if (f.mode === "all" && !p.primary && !states.includes(p.cardState))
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
    if ((f.tag && !p.tags.includes(f.tag)) || (f.year && p.year !== f.year))
      return false;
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
  ].includes(f.sort)
    ? f.sort
    : "title";
  rows.sort((a, b) => {
    const av = a[field as keyof Paper],
      bv = b[field as keyof Paper];
    const delta =
      typeof av === "number" && typeof bv === "number"
        ? av - bv
        : collator.compare(String(av), String(bv));
    return (
      (f.descending ? -delta : delta) ||
      collator.compare(a.library, b.library) ||
      collator.compare(a.key, b.key)
    );
  });
  return {
    rows: rows.slice(
      Math.max(0, f.offset),
      Math.max(0, f.offset) + Math.max(1, Math.min(f.limit, 20000)),
    ),
    total: rows.length,
  };
}
