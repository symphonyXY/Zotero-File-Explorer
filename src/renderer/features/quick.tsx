import { useEffect, useRef, useState } from "react";
import { Search, Pin, ArrowUpRight, FileText, Copy, Star } from "lucide-react";
import { Button, IconButton, Keycap } from "../components/controls";
import { TitleBar } from "../components/title-bar";
import { OperationStatus } from "../components/operation-status";
import { identity } from "../../shared/models";
import { fileRef } from "../../shared/file-batch";
import type { Workspace } from "./use-workspace";
export function Quick({ ws }: { ws: Workspace }) {
  const { t } = ws,
    search = useRef<HTMLInputElement>(null),
    composing = useRef(false),
    pending = useRef<{
      query: Workspace["query"];
      action: "copy" | "open";
    } | null>(null),
    [selection, setSelection] = useState<{
      query: Workspace["query"];
      index: number;
    }>(),
    [pin, setPin] = useState(false);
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
  const rows = ws.rows,
    index = selection?.query === ws.query ? selection.index : 0,
    selected = rows[index];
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
      className="quick-shell glass"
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
        if (e.target !== search.current) return;
        if (e.key === "ArrowDown") {
          e.preventDefault();
          select(index + 1);
        }
        if (e.key === "ArrowUp") {
          e.preventDefault();
          select(index - 1);
        }
        if (e.key === "Enter") {
          e.preventDefault();
          if (!e.repeat) request("open");
        }
        if (
          e.ctrlKey &&
          e.key.toLowerCase() === "c" &&
          search.current?.selectionStart === search.current?.selectionEnd
        ) {
          e.preventDefault();
          if (!e.repeat) request("copy");
        }
      }}
    >
      <TitleBar t={t} quick />
      <div className="quick-search">
        <Search size={22} />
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
          onClick={() => {
            setPin(!pin);
            void window.zfe.call("pin", !pin);
          }}
        >
          <Pin size={16} fill={pin ? "currentColor" : "none"} />
        </IconButton>
        <IconButton
          label={t("main")}
          onClick={() => void window.zfe.call("window", "main")}
        >
          <ArrowUpRight size={18} />
        </IconButton>
      </div>
      <div className="quick-results">
        {rows.map((p, i) => (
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
            <span className="quick-file">
              <FileText size={21} />
            </span>
            <div>
              <strong>{p.title}</strong>
              <small>
                {p.authors} · {p.year} · {p.filename}
              </small>
            </div>
            {p.starred && <Star size={13} />}
            <IconButton
              label={t("copy_files")}
              onDoubleClick={(e) => e.stopPropagation()}
              onClick={() => void ws.files("copy", [p])}
            >
              <Copy size={15} />
            </IconButton>
          </div>
        ))}
        {!rows.length && (
          <div className="quick-empty">
            <Search size={32} />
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
      <OperationStatus
        feedback={ws.feedback}
        receipt={ws.receipt}
        retryCopy={ws.retryCopy}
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
          {t("copy_files")} <Keycap>Esc</Keycap>
        </span>
      </footer>
    </div>
  );
}
