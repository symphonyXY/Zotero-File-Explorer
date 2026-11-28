import { useEffect, useRef, useState } from "react";
import { Search, Pin, ArrowUpRight, FileText, Copy, Star } from "lucide-react";
import { Button, IconButton, Keycap } from "../components/controls";
import { TitleBar } from "../components/title-bar";
import { OperationStatus } from "../components/operation-status";
import type { Workspace } from "./use-workspace";
export function Quick({ ws }: { ws: Workspace }) {
  const { t } = ws,
    search = useRef<HTMLInputElement>(null),
    [index, setIndex] = useState(0),
    [pin, setPin] = useState(false);
  useEffect(() => {
    search.current?.focus();
    const off = window.zfe.onEvent((e) => {
      if (e.type === "focus-search") {
        search.current?.focus();
        search.current?.select();
      }
    });
    return off;
  }, []);
  useEffect(() => setIndex(0), [ws.filters.text, ws.total]);
  const rows = ws.rows.slice(0, 100),
    selected = rows[index];
  useEffect(() => {
    document
      .querySelector(".quick-row.active")
      ?.scrollIntoView({ block: "nearest" });
  }, [index]);
  return (
    <div
      className="quick-shell glass"
      onKeyDown={(e) => {
        if (e.key === "Escape") void window.zfe.call("window", "hide");
        if (e.key === "ArrowDown") {
          e.preventDefault();
          setIndex(Math.min(rows.length - 1, index + 1));
        }
        if (e.key === "ArrowUp") {
          e.preventDefault();
          setIndex(Math.max(0, index - 1));
        }
        if (e.key === "Enter" && selected) void ws.files("open", [selected]);
        if (
          e.ctrlKey &&
          e.key.toLowerCase() === "c" &&
          selected &&
          !(
            e.target instanceof HTMLInputElement &&
            e.target.selectionStart !== e.target.selectionEnd
          )
        ) {
          e.preventDefault();
          void ws.files("copy", [selected]);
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
          onChange={(e) =>
            ws.setFilters({ ...ws.filters, text: e.target.value })
          }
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
            key={p.library + p.key}
            className={`quick-row ${i === index ? "active" : ""}`}
            onClick={() => setIndex(i)}
            onDoubleClick={() => void ws.files("open", [p])}
            draggable
            onDragStart={(e) => {
              e.preventDefault();
              e.dataTransfer.effectAllowed = "copy";
              window.zfe.drag([p]);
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
              onClick={() => void ws.files("copy", [p])}
            >
              <Copy size={15} />
            </IconButton>
          </div>
        ))}
        {!rows.length && (
          <div className="quick-empty">
            <Search size={32} />
            <p>{t(ws.meta.count ? "empty_search" : "first_run")}</p>
            {!ws.meta.count && (
              <Button onClick={() => void ws.sync()}>{t("refresh")}</Button>
            )}
          </div>
        )}
      </div>
      <OperationStatus
        feedback={ws.feedback}
        t={t}
        retry={() => {
          if (ws.feedback.retry === "copy" && selected)
            void ws.files("copy", [selected]);
          else if (ws.feedback.retry === "search") ws.refresh();
          else void ws.sync();
        }}
      />
      <footer>
        <span>
          <Keycap>↑</Keycap>
          <Keycap>↓</Keycap> {t("results_count", { count: ws.total })}
        </span>
        <span>
          <Keycap>Enter</Keycap> {t("open")} <Keycap>Ctrl+C</Keycap>{" "}
          {t("copy_files")} <Keycap>Esc</Keycap>
        </span>
      </footer>
    </div>
  );
}
