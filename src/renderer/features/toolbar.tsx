// 精简搜索与筛选工具区：内置搜索、快捷状态筛选、阅读状态、排序与列显示控制。
import {
  Search,
  SlidersHorizontal,
  X,
  Columns3,
  ChevronDown,
  ArrowUpDown,
} from "lucide-react";
import { useState, useEffect, useRef } from "react";
import { Button, GlassSelect, Keycap } from "../components/controls";
import type { Workspace } from "./use-workspace";
import {
  emptySearch,
  defaults,
  type ReadingStatus,
} from "../../shared/models";

export function Toolbar({
  ws,
  searchRef,
}: {
  ws: Workspace;
  searchRef: React.RefObject<HTMLInputElement | null>;
}) {
  const { t, filters: f, setFilters: set, settings } = ws;
  const [advanced, showAdvanced] = useState(false);
  const [columns, showColumns] = useState(false);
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

  const chip = (
    key: string,
    field: "available" | "card" | "starred" | "needsCard",
  ) => (
    <button
      type="button"
      className={`chip ${f[field] ? "active" : ""}`}
      aria-pressed={Boolean(f[field])}
      onClick={() => set({ ...f, [field]: !f[field] })}
    >
      {t(key)}
    </button>
  );

  const hasActiveFilters = Boolean(
    f.text ||
      f.available ||
      f.card ||
      f.starred ||
      f.needsCard ||
      f.readingStatus ||
      f.year ||
      f.tag ||
      f.fileType ||
      f.collection ||
      f.library ||
      f.mode !== "all",
  );

  const changeSort = (sort: string) => {
    const descending =
      sort === "dateAdded" || sort === "dateModified" || sort === "cardUpdatedAt"
        ? true
        : f.sort === sort
          ? !f.descending
          : false;
    set({ ...f, sort, descending });
    void ws.saveSettings({ ...settings, sort, descending }).catch(ws.fail);
  };

  return (
    <div className="toolbar-area">
      <div className="toolbar-top-row">
        <div className="search-box">
          <Search size={16} />
          <input
            ref={searchRef}
            aria-label={t("search_name")}
            value={f.text}
            placeholder={t("search")}
            onChange={(e) => set({ ...f, text: e.target.value })}
          />
          {f.text && (
            <button
              type="button"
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
      </div>

      <div className="filter-row">
        {chip("available_short", "available")}
        {chip("card_short", "card")}
        {chip("needs_card_short", "needsCard")}
        {chip("starred_short", "starred")}
        <GlassSelect<"" | ReadingStatus>
          className="filter-select"
          label={t("status")}
          value={(f.readingStatus ?? "") as "" | ReadingStatus}
          onChange={(v) => set({ ...f, readingStatus: v })}
          options={[
            { value: "", label: t("card_status_all") },
            { value: "deep", label: t("card_status_deep") },
            { value: "skimmed", label: t("card_status_skimmed") },
            { value: "unread", label: t("card_status_unread") },
          ]}
        />
        <button
          type="button"
          className={`chip ${advanced ? "active" : ""}`}
          onClick={() => showAdvanced(!advanced)}
        >
          <SlidersHorizontal size={13} />
          {t("advanced_filters")}
        </button>

        <button
          type="button"
          className={`clear-filter ${hasActiveFilters ? "visible" : ""}`}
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

        <GlassSelect<string>
          className="sort-select"
          label={t("all_columns")}
          value={f.sort}
          onChange={changeSort}
          options={[
            { value: "title", label: t("title") },
            { value: "year", label: t("year") },
            { value: "dateAdded", label: t("sort_date_added") },
            { value: "cardUpdatedAt", label: t("sort_card_updated") },
            { value: "authors", label: t("authors") },
          ]}
        />
        <button
          type="button"
          className="chip sort-dir-btn"
          aria-label={t(f.descending ? "sort_desc" : "sort_asc")}
          title={t(f.descending ? "sort_desc" : "sort_asc")}
          onClick={() => {
            const descending = !f.descending;
            set({ ...f, descending });
            void ws
              .saveSettings({ ...settings, sort: f.sort, descending })
              .catch(ws.fail);
          }}
        >
          <ArrowUpDown size={13} />
          <span>{f.descending ? "↓" : "↑"}</span>
        </button>

        <div className="columns-wrap" ref={columnsRef}>
          <button
            type="button"
            className="chip"
            onClick={() => showColumns(!columns)}
          >
            <Columns3 size={14} />
            <ChevronDown size={11} />
          </button>
          {columns && (
            <div className="columns-menu popover glass-rim">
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
          <GlassSelect<string>
            label={t("type")}
            value={f.fileType}
            onChange={(v) => set({ ...f, fileType: v })}
            options={[
              { value: "", label: t("all_types") },
              { value: ".pdf", label: "PDF" },
              { value: ".doc", label: "DOC" },
              { value: ".docx", label: "DOCX" },
              { value: ".epub", label: "EPUB" },
            ]}
          />
          <button
            type="button"
            className={`chip ${f.collection === "__unfiled__" ? "active" : ""}`}
            onClick={() =>
              set({
                ...f,
                collection: f.collection === "__unfiled__" ? "" : "__unfiled__",
              })
            }
          >
            {t("unfiled")}
          </button>
        </div>
      )}
    </div>
  );
}
