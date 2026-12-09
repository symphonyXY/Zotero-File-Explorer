// 文献表格单元格绘制：多关键词高亮、三列紧凑条目（题目+作者、状态、速览卡片）与星标交互。
import { ChevronRight, Star, FileText, NotebookPen } from "lucide-react";
import { identity, type Paper } from "../../shared/models";
import { normalize, tokens } from "../../shared/search";
import type { Workspace } from "./use-workspace";
import type { TableRow } from "./paper-table";

/** 多关键词安全高亮：支持多词同时命中，遇到变音组合字符时按字符安全回退。 */
export function Highlight({ text, query }: { text: string; query: string }) {
  const terms = tokens(query).filter(Boolean);
  if (!terms.length || !text) return <>{text}</>;
  const normalized = normalize(text);
  if (normalized.length !== text.length) return <>{text}</>;
  const ranges: [number, number][] = [];
  for (const term of terms) {
    let from = 0;
    while (from < normalized.length) {
      const idx = normalized.indexOf(term, from);
      if (idx === -1) break;
      ranges.push([idx, idx + term.length]);
      from = idx + term.length;
    }
  }
  if (!ranges.length) return <>{text}</>;
  ranges.sort((a, b) => a[0] - b[0]);
  const merged: [number, number][] = [];
  for (const r of ranges) {
    const prev = merged.at(-1);
    if (prev && r[0] <= prev[1]) prev[1] = Math.max(prev[1], r[1]);
    else merged.push([...r]);
  }
  const parts: React.ReactNode[] = [];
  let cursor = 0;
  for (const [start, end] of merged) {
    if (start > cursor) parts.push(text.slice(cursor, start));
    parts.push(<mark key={start}>{text.slice(start, end)}</mark>);
    cursor = end;
  }
  if (cursor < text.length) parts.push(text.slice(cursor));
  return <>{parts}</>;
}

const SHORT_STATUS_KEYS = new Set([
  "available",
  "missing",
  "permission",
  "not_downloaded",
  "no_original",
]);

const PREVIEWABLE_CARD_STATES = new Set([
  "card_exists",
  "card_local",
  "card_multiple",
]);

export interface CardHoverHandlers {
  onEnter: (paper: Paper, rect: DOMRect) => void;
  onLeave: () => void;
}

function shortStatusLabel(status: string, t: Workspace["t"]) {
  return SHORT_STATUS_KEYS.has(status) ? t("status_short_" + status) : t(status);
}

/** 渲染紧凑表格单列单元格。 */
export function renderCell(
  c: string,
  r: TableRow,
  ws: Workspace,
  expanded: Set<string>,
  setExpanded: React.Dispatch<React.SetStateAction<Set<string>>>,
  cardHover?: CardHoverHandlers,
) {
  const { t, filters } = ws;
  const p = r.paper,
    a = r.attachment;
  switch (c) {
    case "title":
      return (
        <div className={`title-cell ${a ? "child" : ""}`}>
          {!a && (
            <button
              type="button"
              className="expand-btn"
              aria-label={p.title}
              aria-expanded={expanded.has(identity(p))}
              onClick={(e) => {
                e.stopPropagation();
                setExpanded((old) => {
                  const next = new Set(old);
                  next.has(identity(p))
                    ? next.delete(identity(p))
                    : next.add(identity(p));
                  return next;
                });
              }}
            >
              <ChevronRight
                size={14}
                className={expanded.has(identity(p)) ? "expanded" : ""}
              />
            </button>
          )}
          {a ? (
            <FileText size={16} className="file-icon" />
          ) : (
            <span
              className={`paper-monogram ${p.cards.length > 0 || p.cardState === "card_exists" ? "has-card" : ""}`}
            >
              <FileText size={16} />
            </span>
          )}
          <div>
            <strong>
              <Highlight
                text={a?.filename || p.title || p.filename}
                query={filters.text}
              />
            </strong>
            <small>
              {a ? (
                [
                  t(a.state),
                  a.key === p.primary ? t("is_primary") : "",
                  a.reason === "supported_no_product_marker" ? "" : t(a.reason),
                ]
                  .filter(Boolean)
                  .join(" · ")
              ) : (
                <Highlight text={p.authors || "—"} query={filters.text} />
              )}
            </small>
          </div>
          {!a && (
            <button
              type="button"
              className={`star-btn ${p.starred ? "starred" : ""}`}
              aria-label={t(p.starred ? "star_remove" : "star_add")}
              onClick={(e) => {
                e.stopPropagation();
                void window.zfe
                  .call("star", { target: p, starred: !p.starred })
                  .catch(ws.fail);
              }}
            >
              <Star size={14} fill={p.starred ? "currentColor" : "none"} />
            </button>
          )}
        </div>
      );
    case "status": {
      const rawStatus = a?.status ?? p.status;
      return (
        <span
          className={`badge ${rawStatus === "available" ? "good" : "muted"}`}
          title={t(rawStatus)}
        >
          {shortStatusLabel(rawStatus, t)}
        </span>
      );
    }
    case "cardState": {
      if (a || p.cardState === "card_none" || p.cardState === "card_na") {
        return <span className="muted">—</span>;
      }
      const previewable = PREVIEWABLE_CARD_STATES.has(p.cardState);
      return (
        <span
          className={`badge card-badge ${previewable ? "card-badge-previewable" : ""}`}
          onMouseEnter={
            previewable && cardHover
              ? (e) => cardHover.onEnter(p, e.currentTarget.getBoundingClientRect())
              : undefined
          }
          onMouseLeave={
            previewable && cardHover ? () => cardHover.onLeave() : undefined
          }
        >
          <NotebookPen size={11} />
          {t(p.cardState)}
        </span>
      );
    }
    case "filename":
      return a?.filename ?? p.filename;
    case "size":
      return ((a?.size ?? p.size) / 1024 / 1024).toFixed(1) + " MB";
    case "type":
      return (
        a?.filename.split(".").at(-1)?.toUpperCase() ??
        p.type.slice(1).toUpperCase()
      );
    case "library":
      return ws.meta.libraries.find((l) => l.id === p.library)?.name ===
        "personal"
        ? t("personal")
        : ws.meta.libraries.find((l) => l.id === p.library)?.name;
    default:
      return String(p[c as keyof Paper] ?? "");
  }
}
