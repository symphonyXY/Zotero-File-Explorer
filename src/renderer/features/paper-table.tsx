// 固定行高虚拟树：只绘制屏幕附近行，拖拽命中区域不随动效缩放。
import { useEffect, useMemo, useRef, useState } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { SearchX, Library } from "lucide-react";
import { identity, type Paper } from "../../shared/models";
import type { TableRow, TableSelection } from "./table-selection";
export type { TableRow } from "./table-selection";
import type { Workspace } from "./use-workspace";
import { Button } from "../components/controls";
import { renderCell } from "./paper-table-cells";
import { FileMenu, FileDetails } from "./paper-table-menu";
export function PaperTable({
  ws,
  selection,
  onInspect,
  onCard,
}: {
  ws: Workspace;
  selection: TableSelection;
  onInspect: (p: Paper) => void;
  onCard: (p: Paper) => void;
}) {
  const { t, settings, filters } = ws,
    [expanded, setExpanded] = useState<Set<string>>(new Set()),
    [menu, setMenu] = useState<{ x: number; y: number; row: TableRow } | null>(
      null,
    ),
    [detail, setDetail] = useState<TableRow | null>(null),
    scroll = useRef<HTMLDivElement>(null),
    anchor = useRef(""),
    cursor = useRef("");
  const flat = useMemo<TableRow[]>(
    () =>
      ws.rows.flatMap((p, paperIndex) => {
        const id = identity(p);
        return [
          { id, paper: p, paperIndex },
          ...(expanded.has(id)
            ? p.attachments
                .filter((a) => a.state !== "excluded")
                .map((a) => ({
                  id: id + "::" + a.key,
                  paper: p,
                  paperIndex,
                  attachment: a,
                }))
            : []),
        ];
      }),
    [ws.rows, expanded],
  );
  const virtual = useVirtualizer({
    count: flat.length,
    getScrollElement: () => scroll.current,
    estimateSize: () => 66,
    overscan: 8,
    getItemKey: (i) => flat[i].id,
  });
  const visibleItems = virtual.getVirtualItems();
  const lastPaper = flat[visibleItems.at(-1)?.index ?? -1]?.paperIndex ?? -1;
  useEffect(() => {
    if (ws.hasMore && lastPaper >= ws.rows.length - 20) ws.loadMore();
  }, [lastPaper, ws.rows.length, ws.hasMore, ws.loadMore]);
  useEffect(() => {
    anchor.current = cursor.current = "";
    if (scroll.current) scroll.current.scrollTop = 0;
    setMenu(null);
    setDetail(null);
  }, [ws.filters, ws.meta.instance]);
  useEffect(() => {
    const close = () => setMenu(null),
      esc = (e: KeyboardEvent) => {
        if (e.key === "Escape") {
          setMenu(null);
          setDetail(null);
        }
      };
    window.addEventListener("click", close);
    window.addEventListener("keydown", esc);
    return () => {
      window.removeEventListener("click", close);
      window.removeEventListener("keydown", esc);
    };
  }, []);
  const select = (
    r: TableRow,
    index: number,
    e: { shiftKey: boolean; ctrlKey: boolean },
  ) => {
    if (e.shiftKey) {
      const start = flat.findIndex((item) => item.id === anchor.current);
      const from = start < 0 ? index : start;
      selection.replace(
        flat.slice(Math.min(from, index), Math.max(from, index) + 1),
      );
      if (start < 0) anchor.current = r.id;
    } else {
      if (e.ctrlKey) selection.toggle(r);
      else selection.replace([r]);
      anchor.current = r.id;
    }
    cursor.current = r.id;
    onInspect(r.paper);
  };
  const action = (act: string, r: TableRow) => {
    void selection.act(act, r);
  };
  const override = async (r: TableRow, values: any) => {
    try {
      await window.zfe.call("override", {
        paper: r.paper,
        target: r.attachment ?? r.paper,
        values,
      });
    } catch (e) {
      ws.fail(e);
    }
  };
  const grid = settings.columns
      .map((c) => `${settings.columnWidths[c] ?? 120}px`)
      .join(" "),
    totalWidth = settings.columns.reduce(
      (sum, c) => sum + (settings.columnWidths[c] ?? 120),
      0,
    );
  const cell = (c: string, r: TableRow) =>
    renderCell(c, r, ws, expanded, setExpanded);
  return (
    <div className="table-shell">
      <div
        className="table-scroll"
        ref={scroll}
        tabIndex={0}
        role="treegrid"
        aria-label={t("results")}
        aria-multiselectable="true"
        onKeyDown={(e) => {
          if (e.ctrlKey && e.key.toLowerCase() === "a") {
            e.preventDefault();
            selection.selectAll(flat);
          }
          if (["ArrowDown", "ArrowUp"].includes(e.key)) {
            e.preventDefault();
            const position = flat.findIndex((r) => r.id === cursor.current);
            const index = Math.max(
              0,
              Math.min(
                flat.length - 1,
                position + (e.key === "ArrowDown" ? 1 : -1),
              ),
            );
            const r = flat[index];
            if (r) {
              select(r, index, e);
              virtual.scrollToIndex(index);
            }
          }
          if (e.key === "Enter") {
            if (selection.count) void selection.act("open");
          }
        }}
      >
        <div
          className="table-head"
          role="row"
          style={{ gridTemplateColumns: grid, minWidth: totalWidth }}
        >
          {settings.columns.map((c) => (
            <div
              key={c}
              role="columnheader"
              aria-sort={
                filters.sort === c
                  ? filters.descending
                    ? "descending"
                    : "ascending"
                  : "none"
              }
            >
              <button
                onClick={() => {
                  const descending =
                    filters.sort === c ? !filters.descending : false;
                  ws.setFilters({
                    ...filters,
                    sort: c,
                    descending,
                  });
                  void ws
                    .saveSettings({ ...settings, sort: c, descending })
                    .catch(ws.fail);
                }}
              >
                {t(c === "cardState" ? "card_state" : c)}
                {filters.sort === c && (filters.descending ? " ↓" : " ↑")}
              </button>
              <span
                className="column-resizer"
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  e.currentTarget.dataset.start = String(e.clientX);
                  e.currentTarget.dataset.width = String(
                    settings.columnWidths[c],
                  );
                }}
                onPointerMove={(e) => {
                  if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                    const width =
                      Number(e.currentTarget.dataset.width) +
                      e.clientX -
                      Number(e.currentTarget.dataset.start);
                    ws.setSettings({
                      ...settings,
                      columnWidths: {
                        ...settings.columnWidths,
                        [c]: Math.max(
                          c === "title" ? 220 : 65,
                          Math.min(1000, width),
                        ),
                      },
                    });
                  }
                }}
                onPointerUp={(e) => {
                  e.currentTarget.releasePointerCapture(e.pointerId);
                  void ws.saveSettings(ws.settings).catch(ws.fail);
                }}
              />
            </div>
          ))}
        </div>
        {flat.length ? (
          <div
            className="virtual-space"
            style={{ height: virtual.getTotalSize(), minWidth: totalWidth }}
          >
            {visibleItems.map((v) => {
              const r = flat[v.index];
              return (
                <div
                  key={r.id}
                  className={`paper-row ${selection.has(r) ? "selected" : ""} ${r.attachment ? "attachment-row" : ""}`}
                  role="row"
                  aria-selected={selection.has(r)}
                  data-row-id={r.id}
                  style={{
                    gridTemplateColumns: grid,
                    transform: `translateY(${v.start}px)`,
                    height: 66,
                  }}
                  onClick={(e) => select(r, v.index, e)}
                  onDoubleClick={() => action("open", r)}
                  draggable
                  onDragStart={(e) => {
                    e.preventDefault();
                    e.dataTransfer.effectAllowed = "copy";
                    void selection.act("drag", r);
                  }}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    if (!selection.has(r))
                      select(r, v.index, { shiftKey: false, ctrlKey: false });
                    setMenu({
                      x: Math.min(e.clientX, window.innerWidth - 250),
                      y: Math.min(e.clientY, window.innerHeight - 380),
                      row: r,
                    });
                  }}
                >
                  {settings.columns.map((c) => (
                    <div
                      role="gridcell"
                      key={c}
                      title={c === "title" ? r.paper.title : undefined}
                    >
                      {cell(c, r)}
                    </div>
                  ))}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="empty-state">
            {ws.meta.count ? <SearchX size={42} /> : <Library size={44} />}
            <h2>{t(ws.meta.count ? "empty_search" : "empty_title")}</h2>
            <p>{t(ws.meta.count ? "empty_search_hint" : "empty_hint")}</p>
            <Button
              primary
              onClick={() =>
                ws.meta.count
                  ? ws.setFilters({
                      ...filters,
                      text: "",
                      library: "",
                      collection: "",
                      mode: "all",
                      available: false,
                      card: false,
                      starred: false,
                      tag: "",
                      year: "",
                      fileType: "",
                    })
                  : void ws.sync()
              }
            >
              {t(ws.meta.count ? "clear_filters" : "refresh")}
            </Button>
          </div>
        )}
      </div>
      <footer className="table-footer">
        <span>
          {ws.searching
            ? t("searching")
            : t("results_count", { count: ws.total.toLocaleString() })}
        </span>
        <span>
          {selection.count
            ? t("selected_count", { count: selection.count })
            : t("drag_hint")}
        </span>
      </footer>
      {menu && (
        <FileMenu
          menu={menu}
          ws={ws}
          action={action}
          override={override}
          onCard={onCard}
          onDetails={setDetail}
        />
      )}
      {detail && (
        <FileDetails detail={detail} t={t} close={() => setDetail(null)} />
      )}
    </div>
  );
}
