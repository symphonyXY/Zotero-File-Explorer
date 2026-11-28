// 文献树单元格：高亮、徽章、星标和展开按钮。
import { ChevronRight, Star, FileText, NotebookPen } from "lucide-react";
import { identity, type Paper } from "../../shared/models";
import { normalize, tokens } from "../../shared/search";
import type { Workspace } from "./use-workspace";
import type { TableRow } from "./paper-table";
function Highlight({ text, query }: { text: string; query: string }) {
  const terms = tokens(query).filter(Boolean),
    normalized = normalize(text);
  const term = terms.find((t) => normalized.includes(t));
  if (!term) return <>{text}</>;
  const at = normalized.indexOf(term);
  if (normalized.length !== text.length) return <>{text}</>;
  return (
    <>
      {text.slice(0, at)}
      <mark>{text.slice(at, at + term.length)}</mark>
      {text.slice(at + term.length)}
    </>
  );
}

export function renderCell(
  c: string,
  r: TableRow,
  ws: Workspace,
  expanded: Set<string>,
  setExpanded: React.Dispatch<React.SetStateAction<Set<string>>>,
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
            <span className="paper-monogram">
              <FileText size={18} />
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
              {a
                ? t(a.state) + " · " + a.reason.split(":")[0]
                : p.doi || p.filename || t("no_original")}
            </small>
          </div>
          {!a && (
            <button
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
    case "status":
      return (
        <span
          className={`badge ${(a?.status ?? p.status) === "available" ? "good" : "muted"}`}
        >
          {t(a?.status ?? p.status)}
        </span>
      );
    case "cardState":
      return !a && p.cardState !== "card_none" && p.cardState !== "card_na" ? (
        <span className="badge card-badge">
          <NotebookPen size={11} />
          {t(p.cardState)}
        </span>
      ) : (
        <span className="muted">—</span>
      );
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
