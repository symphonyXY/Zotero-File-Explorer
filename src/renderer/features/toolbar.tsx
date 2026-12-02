import {
  Search,
  Copy,
  RefreshCw,
  SlidersHorizontal,
  X,
  NotebookPen,
  Columns3,
  ChevronDown,
} from "lucide-react";
import { useState, useEffect, useRef } from "react";
import { Button, Keycap } from "../components/controls";
import type { Workspace } from "./use-workspace";
import { emptySearch, defaults } from "../../shared/models";
export function Toolbar({
  ws,
  copy,
  card,
  searchRef,
  selected,
  fileAction,
}: {
  ws: Workspace;
  copy: () => void;
  card: () => void;
  searchRef: React.RefObject<HTMLInputElement | null>;
  selected: boolean;
  fileAction: "copy" | "inspect" | "verify";
}) {
  const { t, filters: f, setFilters: set, settings } = ws,
    [advanced, showAdvanced] = useState(false),
    [columns, showColumns] = useState(false);
  const columnsRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") showColumns(false);
    };
    const outside = (e: PointerEvent) => {
      if (!columnsRef.current?.contains(e.target as Node)) showColumns(false);
    };
    document.addEventListener("keydown", key);
    document.addEventListener("pointerdown", outside);
    return () => {
      document.removeEventListener("keydown", key);
      document.removeEventListener("pointerdown", outside);
    };
  }, []);
  const chip = (key: string, field: "available" | "card" | "starred") => (
    <button
      className={`chip ${f[field] ? "active" : ""}`}
      aria-pressed={f[field]}
      onClick={() => set({ ...f, [field]: !f[field] })}
    >
      {t(key)}
    </button>
  );
  return (
    <div className="toolbar-area">
      <div className="workspace-heading">
        <div>
          <div className="eyebrow">ZOTERO FILE EXPLORER</div>
          <h1>
            {t(
              f.starred ? "starred_papers" : f.mode === "all" ? "all" : f.mode,
            )}
          </h1>
          <p>{t("results_count", { count: ws.total.toLocaleString() })}</p>
        </div>
        <div className="main-actions">
          <Button
            primary={fileAction === "copy" || fileAction === "inspect"}
            onClick={copy}
            disabled={!selected}
          >
            <Copy size={15} />
            {t(fileAction === "inspect" ? "inspect_attachments" : "copy_files")}
          </Button>
          <Button onClick={card} disabled={!selected}>
            <NotebookPen size={15} />
            {t("card_state")}
          </Button>
          <Button
            primary={ws.loaded && !ws.meta.count}
            busy={
              ws.feedback.kind === "busy" && ws.feedback.message === "syncing"
            }
            onClick={() => void ws.sync()}
          >
            <RefreshCw size={15} />
            {t("refresh")}
          </Button>
        </div>
      </div>
      <div className="search-box">
        <Search size={18} />
        <input
          ref={searchRef}
          aria-label={t("search_name")}
          value={f.text}
          placeholder={t("search")}
          onChange={(e) => set({ ...f, text: e.target.value })}
        />
        {f.text && (
          <button
            className="plain"
            aria-label={t("clear_filters")}
            onClick={() => set({ ...f, text: "" })}
          >
            <X size={14} />
          </button>
        )}
        <Keycap>Ctrl</Keycap>
        <Keycap>F</Keycap>
      </div>
      <div className="filter-row">
        {chip("available_short", "available")}
        {chip("card_short", "card")}
        {chip("starred_short", "starred")}
        <button
          className={`chip ${advanced ? "active" : ""}`}
          onClick={() => showAdvanced(!advanced)}
        >
          <SlidersHorizontal size={13} />
          {t("advanced_filters")}
        </button>
        <button
          className="clear-filter"
          onClick={() =>
            set({
              ...emptySearch,
              sort: f.sort,
              descending: f.descending,
              limit: f.limit,
            })
          }
        >
          {t("clear_filters")}
        </button>
        <div className="columns-wrap" ref={columnsRef}>
          <button className="chip" onClick={() => showColumns(!columns)}>
            <Columns3 size={14} />
            <ChevronDown size={11} />
          </button>
          {columns && (
            <div className="columns-menu popover">
              {Object.keys(settings.columnWidths).map((c) => (
                <label key={c}>
                  <input
                    type="checkbox"
                    checked={settings.columns.includes(c)}
                    disabled={c === "title"}
                    onChange={() =>
                      void ws
                        .saveSettings({
                          ...settings,
                          columns: settings.columns.includes(c)
                            ? settings.columns.filter((v) => v !== c)
                            : [...settings.columns, c],
                        })
                        .catch(ws.fail)
                    }
                  />
                  {t(c === "cardState" ? "card_state" : c)}
                </label>
              ))}
              <Button
                onClick={() => {
                  void ws.saveSettings({
                    ...settings,
                    columns: [...defaults.columns],
                    columnWidths: { ...defaults.columnWidths },
                  });
                  showColumns(false);
                }}
              >
                {t("reset_layout")}
              </Button>
            </div>
          )}
        </div>
      </div>
      {advanced && (
        <div className="advanced-bar">
          <input
            aria-label={t("year")}
            placeholder={t("year")}
            value={f.year}
            onChange={(e) => set({ ...f, year: e.target.value })}
          />
          <input
            aria-label={t("tag")}
            placeholder={t("tag")}
            value={f.tag}
            onChange={(e) => set({ ...f, tag: e.target.value })}
          />
          <select
            aria-label={t("type")}
            value={f.fileType}
            onChange={(e) => set({ ...f, fileType: e.target.value })}
          >
            <option value="">{t("all_types")}</option>
            {[".pdf", ".doc", ".docx", ".epub"].map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
          <button
            className="chip"
            onClick={() => set({ ...f, collection: "__unfiled__" })}
          >
            {t("unfiled")}
          </button>
        </div>
      )}
    </div>
  );
}
