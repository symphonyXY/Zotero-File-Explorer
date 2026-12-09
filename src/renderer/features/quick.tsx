// 分栏 Spotlight 快捷搜索窗：左搜文献（带词项高亮与卡片徽章），右实时预览记忆速览卡与原件动作。
import { useEffect, useRef, useState } from "react";
import {
  Search,
  Pin,
  ArrowUpRight,
  FileText,
  Copy,
  Star,
  NotebookPen,
  ExternalLink,
  BookOpen,
} from "lucide-react";
import { Button, IconButton, Keycap } from "../components/controls";
import { TitleBar } from "../components/title-bar";
import { OperationStatus } from "../components/operation-status";
import { Markdown } from "../components/markdown";
import { Highlight } from "./paper-table-cells";
import { identity } from "../../shared/models";
import { paperHasCard } from "../../shared/search";
import { fileRef } from "../../shared/file-batch";
import type { Workspace } from "./use-workspace";

export function Quick({ ws }: { ws: Workspace }) {
  const { t } = ws;
  const search = useRef<HTMLInputElement>(null);
  const composing = useRef(false);
  const pending = useRef<{
    query: Workspace["query"];
    action: "copy" | "open";
  } | null>(null);
  const [selection, setSelection] = useState<{
    query: Workspace["query"];
    index: number;
  }>();
  const [pin, setPin] = useState(false);
  const [peekText, setPeekText] = useState("");

  useEffect(() => {
    search.current?.focus();
    const cancel = () => {
      pending.current = null;
    };
    const visibility = () => {
      if (document.hidden) cancel();
    };
    const off = window.zfe.onEvent((e) => {
      if (e.type === "visibility" && !e.data) cancel();
      if (e.type === "focus-search") {
        cancel();
        search.current?.focus();
        search.current?.select();
      }
    });
    window.addEventListener("blur", cancel);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      off();
      window.removeEventListener("blur", cancel);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, []);

  const rows = ws.rows;
  const index = selection?.query === ws.query ? selection.index : 0;
  const selected = rows[index];
  const selectedId = selected ? identity(selected) : "";
  const selectedHasCard = selected ? paperHasCard(selected) : false;

  useEffect(() => {
    let alive = true;
    setPeekText("");
    if (!selected || !selectedHasCard || ws.searchState === "pending") return;
    void window.zfe
      .call<{
        draftText?: string | null;
        zoteroText?: string | null;
      }>("card-peek", { target: selected })
      .then((res) => {
        if (!alive || !res) return;
        setPeekText(res.draftText ?? res.zoteroText ?? "");
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [selectedId, selectedHasCard, ws.searchState]);

  const select = (i: number) => {
    pending.current = null;
    setSelection({
      query: ws.query,
      index: Math.max(0, Math.min(rows.length - 1, i)),
    });
  };

  const request = (action: "copy" | "open") => {
    if (ws.searchState === "pending")
      pending.current ??= { query: ws.query, action };
    else if (selected) void ws.files(action, [selected]);
  };

  useEffect(() => {
    const intent = pending.current;
    if (!intent) return;
    if (intent.query === ws.query && ws.searchState === "pending") return;
    pending.current = null;
    if (intent.query === ws.query && selected && !document.hidden)
      void ws.files(intent.action, [selected]);
  }, [ws.query, ws.searchState, selected, ws.files]);

  useEffect(() => {
    document
      .querySelector(".quick-row.active")
      ?.scrollIntoView({ block: "nearest" });
  }, [selected]);

  return (
    <div
      className="quick-shell glass glass-rim"
      onKeyDown={(e) => {
        if (
          composing.current ||
          e.nativeEvent.isComposing ||
          e.nativeEvent.keyCode === 229
        )
          return;
        if (e.key === "Escape") {
          e.preventDefault();
          pending.current = null;
          void window.zfe.call("window", "hide");
          return;
        }
        const target = e.target as HTMLElement | null;
        // 焦点位于原生按钮（置顶/复制等）时让回车正常触发该按钮，其余区域均响应列表键盘导航。
        if (target instanceof HTMLButtonElement) return;
        if (e.key === "ArrowDown") {
          e.preventDefault();
          if (
            search.current &&
            search.current.selectionStart !== search.current.selectionEnd
          ) {
            const end = search.current.value.length;
            search.current.setSelectionRange(end, end);
          }
          select(index + 1);
        } else if (e.key === "ArrowUp") {
          e.preventDefault();
          if (
            search.current &&
            search.current.selectionStart !== search.current.selectionEnd
          ) {
            const end = search.current.value.length;
            search.current.setSelectionRange(end, end);
          }
          select(index - 1);
        } else if (e.key === "Enter" && e.ctrlKey && selected) {
          e.preventDefault();
          void window.zfe.call("open-main-card", {
            instance: selected.instance,
            library: selected.library,
            key: selected.key,
          });
        } else if (e.key === "Enter") {
          e.preventDefault();
          if (!e.repeat) request("open");
        } else if (
          e.ctrlKey &&
          e.key.toLowerCase() === "c" &&
          (target !== search.current ||
            search.current?.selectionStart === search.current?.selectionEnd)
        ) {
          e.preventDefault();
          if (!e.repeat) request("copy");
        }
      }}
    >
      <TitleBar t={t} quick />
      <div className="quick-search">
        <Search size={20} />
        <input
          ref={search}
          aria-label={t("search_name")}
          placeholder={t("search")}
          value={ws.filters.text}
          onBlur={() => {
            pending.current = null;
            composing.current = false;
          }}
          onCompositionStart={() => {
            pending.current = null;
            composing.current = true;
          }}
          onCompositionEnd={() => {
            composing.current = false;
          }}
          onChange={(e) => {
            pending.current = null;
            ws.setFilters({ ...ws.filters, text: e.target.value });
          }}
        />
        <IconButton
          label={t("top")}
          aria-pressed={pin}
          className={pin ? "active-toggle" : ""}
          onClick={() => {
            setPin(!pin);
            void window.zfe.call("pin", !pin);
          }}
        >
          <Pin size={15} fill={pin ? "currentColor" : "none"} />
        </IconButton>
        <IconButton
          label={t("main")}
          onClick={() => void window.zfe.call("window", "main")}
        >
          <ArrowUpRight size={17} />
        </IconButton>
      </div>

      <div className="quick-split">
        <div className="quick-results">
          {rows.map((p, i) => {
            const hasCard =
              p.hasLocalCard ||
              p.hasLocalDraft ||
              ["card_exists", "card_local", "card_multiple"].includes(
                p.cardState,
              );
            return (
              <div
                key={identity(p)}
                className={`quick-row ${i === index ? "active" : ""}`}
                onClick={() => select(i)}
                onDoubleClick={() => void ws.files("open", [p])}
                draggable
                onDragStart={(e) => {
                  e.preventDefault();
                  e.dataTransfer.effectAllowed = "copy";
                  window.zfe.drag([fileRef(p)]);
                }}
              >
                <span className={`quick-file ${hasCard ? "has-card" : ""}`}>
                  {hasCard ? <BookOpen size={18} /> : <FileText size={18} />}
                </span>
                <div className="quick-row-text">
                  <strong>
                    <Highlight text={p.title} query={ws.filters.text} />
                  </strong>
                  <small>
                    {p.tldr ||
                      [p.authors, p.year, p.filename]
                        .filter(Boolean)
                        .join(" · ")}
                  </small>
                </div>
                {p.starred && <Star size={13} className="quick-star" fill="currentColor" />}
                <IconButton
                  label={t("copy_files")}
                  onDoubleClick={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    void ws.files("copy", [p]);
                  }}
                >
                  <Copy size={14} />
                </IconButton>
              </div>
            );
          })}
          {!rows.length && (
            <div className="quick-empty">
              <Search size={30} />
              <p>
                {t(
                  ws.searchState === "pending"
                    ? "searching"
                    : ws.searchState === "error"
                      ? "quick_search_failed"
                      : ws.meta.count
                        ? "empty_search"
                        : "first_run",
                )}
              </p>
              {ws.searchState === "ready" && !ws.meta.count && (
                <Button onClick={() => void ws.sync()}>{t("refresh")}</Button>
              )}
            </div>
          )}
        </div>

        {/* 右侧实时记忆速览卡分栏 */}
        <aside className="quick-peek">
          {!selected ? (
            <div className="quick-peek-empty">
              <BookOpen size={28} />
              <p>{t("inspector_hint")}</p>
            </div>
          ) : (
            <>
              <div className="quick-peek-scroll">
                <div className="quick-peek-meta">
                  <span>
                    {[selected.venue, selected.year]
                      .filter(Boolean)
                      .join(" · ") ||
                      selected.filename ||
                      "—"}
                  </span>
                  {selected.readingStatus &&
                    selected.readingStatus !== "unread" && (
                      <span
                        className={`status-pill ${selected.readingStatus} active`}
                      >
                        {t("card_status_" + selected.readingStatus)}
                      </span>
                    )}
                </div>
                <h3>{selected.title}</h3>
                {selected.authors && (
                  <p className="quick-peek-authors">{selected.authors}</p>
                )}

                {selected.tldr && (
                  <div className="quick-peek-tldr">
                    <span>{t("card_tldr_label")}</span>
                    <p>{selected.tldr}</p>
                  </div>
                )}

                {(selected.cardKeywords?.length ?? 0) > 0 && (
                  <div className="quick-peek-kws">
                    {selected.cardKeywords!.slice(0, 6).map((kw) => (
                      <span key={kw} className="tag">
                        {kw}
                      </span>
                    ))}
                  </div>
                )}

                {peekText ? (
                  <div className="quick-peek-md">
                    <Markdown text={peekText} />
                  </div>
                ) : selected.abstract ? (
                  <div className="quick-peek-abstract">
                    <span>{t("card_abstract_label")}</span>
                    <p>{selected.abstract}</p>
                  </div>
                ) : (
                  <p className="muted quick-peek-none">{t("no_preview")}</p>
                )}
              </div>

              <div className="quick-peek-actions">
                <Button
                  primary
                  disabled={!selected.primary && !selected.filename}
                  onClick={() => void ws.files("open", [selected])}
                >
                  <ExternalLink size={14} />
                  {t("open")}
                </Button>
                <Button
                  onClick={() =>
                    void window.zfe.call("open-main-card", {
                      instance: selected.instance,
                      library: selected.library,
                      key: selected.key,
                    })
                  }
                >
                  <NotebookPen size={14} />
                  {t("card_state")}
                </Button>
              </div>
            </>
          )}
        </aside>
      </div>

      <OperationStatus
        feedback={ws.feedback}
        receipt={ws.receipt}
        retryCopy={ws.retryCopy}
        dismiss={ws.dismissFeedback}
        t={t}
        retry={() => {
          if (ws.feedback.retry === "copy") void ws.retryCopy();
          else if (ws.feedback.retry === "search") ws.retrySearch();
          else void ws.sync();
        }}
      />

      <footer>
        <span>
          <Keycap>↑</Keycap>
          <Keycap>↓</Keycap>{" "}
          {ws.searchState === "ready" &&
            t(rows.length < ws.total ? "quick_limited" : "results_count", {
              count: ws.total,
              shown: rows.length,
            })}
          <span
            className="sr-only"
            role="status"
            aria-live="polite"
            aria-atomic="true"
          >
            {selected
              ? t("quick_selection", {
                  title: selected.title,
                  index: index + 1,
                  count: ws.total,
                })
              : ""}
          </span>
        </span>
        <span>
          <Keycap>Enter</Keycap> {t("open")} <Keycap>Ctrl+C</Keycap>{" "}
          {t("copy_files")} <Keycap>Ctrl+Enter</Keycap> {t("card_state")}{" "}
          <Keycap>Esc</Keycap>
        </span>
      </footer>
    </div>
  );
}
