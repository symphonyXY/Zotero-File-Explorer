// 虚拟紧凑文献表格：三列极简布局（题目+作者、状态、速览卡片）、1:1 自由拖列宽、零闪屏查询与空格大卡。
import { useEffect, useMemo, useRef, useState } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { SearchX, Library } from "lucide-react";
import {
  columnMinWidth,
  defaults,
  identity,
  type Paper,
} from "../../shared/models";
import { sortAttachments } from "../../shared/classification";
import type { TableRow, TableSelection } from "./table-selection";
export type { TableRow } from "./table-selection";
import type { Workspace } from "./use-workspace";
import { Button } from "../components/controls";
import { useScrollEdge } from "../components/physics";
import { renderCell, type CardHoverHandlers } from "./paper-table-cells";
import { FileMenu, FileDetails } from "./paper-table-menu";
import {
  CardHoverPreview,
  type CardHoverAnchor,
} from "./card-hover-preview";

export const TABLE_ROW_HEIGHT = 62;

export function PaperTable({
  ws,
  selection,
  onInspect,
  onCard,
  onQuickLook,
  onScrolledChange,
}: {
  ws: Workspace;
  selection: TableSelection;
  onInspect: (p: Paper) => void;
  onCard: (p: Paper) => void;
  onQuickLook: (p: Paper) => void;
  onScrolledChange?: (scrolled: boolean) => void;
}) {
  const { t, settings, filters } = ws;
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [menu, setMenu] = useState<{ x: number; y: number; row: TableRow } | null>(
    null,
  );
  const [detail, setDetail] = useState<TableRow | null>(null);
  const [hoverCard, setHoverCard] = useState<CardHoverAnchor | null>(null);
  const [colWidths, setColWidths] = useState<{ [k: string]: number } | null>(null);
  const colWidthsRef = useRef<{ [k: string]: number } | null>(null);
  const hoverOpenTimer = useRef<number | null>(null);
  const hoverCloseTimer = useRef<number | null>(null);
  const pointerInPopover = useRef(false);
  const scroll = useRef<HTMLDivElement>(null);
  const anchor = useRef("");
  const cursor = useRef("");
  const scrolled = useScrollEdge(scroll);

  useEffect(() => {
    onScrolledChange?.(scrolled);
  }, [scrolled, onScrolledChange]);

  const activeWidths = colWidths ?? settings.columnWidths;
  const sourceRows = ws.displayRows;

  const flat = useMemo<TableRow[]>(
    () =>
      sourceRows.flatMap((p, paperIndex) => {
        const id = identity(p);
        return [
          { id, paper: p, paperIndex },
          ...(expanded.has(id)
            ? sortAttachments(
                p.attachments.filter((a) => a.state !== "excluded"),
                p.primary,
              ).map((a) => ({
                id: id + "::" + a.key,
                paper: p,
                paperIndex,
                attachment: a,
              }))
            : []),
        ];
      }),
    [sourceRows, expanded],
  );

  const virtual = useVirtualizer({
    count: flat.length,
    getScrollElement: () => scroll.current,
    estimateSize: () => TABLE_ROW_HEIGHT,
    overscan: 8,
    getItemKey: (i) => flat[i].id,
  });

  const visibleItems = virtual.getVirtualItems();
  const lastPaper = flat[visibleItems.at(-1)?.index ?? -1]?.paperIndex ?? -1;
  useEffect(() => {
    if (ws.hasMore && lastPaper >= ws.rows.length - 20) ws.loadMore();
  }, [lastPaper, ws.rows.length, ws.hasMore, ws.loadMore]);

  const clearHoverTimers = () => {
    if (hoverOpenTimer.current !== null) {
      window.clearTimeout(hoverOpenTimer.current);
      hoverOpenTimer.current = null;
    }
    if (hoverCloseTimer.current !== null) {
      window.clearTimeout(hoverCloseTimer.current);
      hoverCloseTimer.current = null;
    }
  };

  const dismissHover = () => {
    clearHoverTimers();
    pointerInPopover.current = false;
    setHoverCard(null);
  };

  const scheduleHoverClose = () => {
    if (hoverOpenTimer.current !== null) {
      window.clearTimeout(hoverOpenTimer.current);
      hoverOpenTimer.current = null;
    }
    if (hoverCloseTimer.current !== null) {
      window.clearTimeout(hoverCloseTimer.current);
    }
    hoverCloseTimer.current = window.setTimeout(() => {
      hoverCloseTimer.current = null;
      if (!pointerInPopover.current) setHoverCard(null);
    }, 200);
  };

  const cardHover: CardHoverHandlers = {
    onEnter: (paper, domRect) => {
      clearHoverTimers();
      const snapshot = {
        top: domRect.top,
        left: domRect.left,
        right: domRect.right,
        bottom: domRect.bottom,
        width: domRect.width,
        height: domRect.height,
      };
      // 已打开其他卡片浮窗时立即切换，初次悬停延迟 160ms 防快速划过闪烁。
      if (hoverCard) {
        setHoverCard({ paper, rect: snapshot });
      } else {
        hoverOpenTimer.current = window.setTimeout(() => {
          hoverOpenTimer.current = null;
          setHoverCard({ paper, rect: snapshot });
        }, 160);
      }
    },
    onLeave: scheduleHoverClose,
  };

  useEffect(() => clearHoverTimers, []);

  useEffect(() => {
    anchor.current = cursor.current = "";
    if (scroll.current) scroll.current.scrollTop = 0;
    setMenu(null);
    setDetail(null);
    dismissHover();
  }, [ws.filters, ws.meta.instance]);

  useEffect(() => {
    const close = () => setMenu(null),
      esc = (e: KeyboardEvent) => {
        if (e.key === "Escape") {
          setMenu(null);
          setDetail(null);
          dismissHover();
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

  const getColWidth = (c: string) =>
    Math.max(
      columnMinWidth(c, settings.language),
      activeWidths[c] ?? defaults.columnWidths[c] ?? 120,
    );
  const grid = settings.columns.map((c) => `${getColWidth(c)}px`).join(" ");
  const totalWidth = settings.columns.reduce((sum, c) => sum + getColWidth(c), 0);

  const cell = (c: string, r: TableRow) =>
    renderCell(c, r, ws, expanded, setExpanded, cardHover);

  const showEmpty = !flat.length && !ws.searching;

  return (
    <div
      className="table-shell mode-table"
      data-stale={ws.searching && flat.length ? "true" : undefined}
    >
      <div
        className="table-scroll"
        ref={scroll}
        tabIndex={0}
        role="treegrid"
        aria-label={t("results")}
        aria-multiselectable="true"
        onScroll={() => {
          if (!pointerInPopover.current) dismissHover();
        }}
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
          if (e.key === " ") {
            const activeRow =
              flat.find((r) => r.id === cursor.current) ??
              selection.loadedSelection[0];
            if (activeRow) {
              e.preventDefault();
              onQuickLook(activeRow.paper);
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
          style={{ gridTemplateColumns: grid, minWidth: totalWidth, width: "100%" }}
        >
          {settings.columns.map((c) => (
            <div
              key={c}
              data-col={c}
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
                type="button"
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
                onClick={(e) => e.stopPropagation()}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                  e.currentTarget.setPointerCapture(e.pointerId);
                  e.currentTarget.dataset.start = String(e.clientX);
                  e.currentTarget.dataset.width = String(getColWidth(c));
                }}
                onPointerMove={(e) => {
                  if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
                  const width =
                    Number(e.currentTarget.dataset.width) +
                    e.clientX -
                    Number(e.currentTarget.dataset.start);
                  const next = {
                    ...activeWidths,
                    [c]: Math.max(
                      columnMinWidth(c, settings.language),
                      Math.min(1400, Math.round(width)),
                    ),
                  };
                  colWidthsRef.current = next;
                  setColWidths(next);
                }}
                onPointerUp={(e) => {
                  if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
                  e.currentTarget.releasePointerCapture(e.pointerId);
                  const finalWidths = colWidthsRef.current;
                  colWidthsRef.current = null;
                  if (finalWidths) {
                    const nextSettings = {
                      ...settings,
                      columnWidths: finalWidths,
                    };
                    ws.setSettings(nextSettings);
                    setColWidths(null);
                    void ws.saveSettings(nextSettings).catch(ws.fail);
                  }
                }}
                onPointerCancel={(e) => {
                  if (e.currentTarget.hasPointerCapture(e.pointerId))
                    e.currentTarget.releasePointerCapture(e.pointerId);
                  colWidthsRef.current = null;
                  setColWidths(null);
                }}
              />
            </div>
          ))}
        </div>

        {flat.length ? (
          <div
            className="virtual-space"
            style={{
              height: virtual.getTotalSize(),
              minWidth: totalWidth,
              width: "100%",
            }}
          >
            {visibleItems.map((v) => {
              const r = flat[v.index];
              const canDrag = Boolean(
                r.attachment
                  ? r.attachment.status === "available"
                  : r.paper.status === "available",
              );
              return (
                <div
                  key={r.id}
                  className={`paper-row table-row ${selection.has(r) ? "selected" : ""} ${r.attachment ? "attachment-row" : ""}`}
                  role="row"
                  aria-selected={selection.has(r)}
                  data-row-id={r.id}
                  style={{
                    gridTemplateColumns: grid,
                    transform: `translateY(${v.start}px)`,
                    height: TABLE_ROW_HEIGHT,
                  }}
                  onClick={(e) => select(r, v.index, e)}
                  onDoubleClick={() => action("open", r)}
                  draggable={canDrag}
                  onDragStart={(e) => {
                    e.preventDefault();
                    e.dataTransfer.effectAllowed = "copy";
                    void selection.act("drag", r);
                  }}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    dismissHover();
                    if (!selection.has(r))
                      select(r, v.index, { shiftKey: false, ctrlKey: false });
                    const menuW = 252;
                    const menuH = r.attachment ? 440 : 280;
                    setMenu({
                      x: Math.max(8, Math.min(e.clientX, window.innerWidth - menuW)),
                      y: Math.max(56, Math.min(e.clientY, window.innerHeight - menuH)),
                      row: r,
                    });
                  }}
                >
                  {settings.columns.map((c) => (
                    <div
                      role="gridcell"
                      key={c}
                      data-col={c}
                      title={c === "title" ? r.paper.title : undefined}
                    >
                      {cell(c, r)}
                    </div>
                  ))}
                </div>
              );
            })}
          </div>
        ) : showEmpty ? (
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
                      needsCard: false,
                      readingStatus: "",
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
        ) : null}
      </div>

      <footer className="table-footer">
        <span>
          {ws.searching
            ? t("searching")
            : t("results_count", { count: ws.displayTotal.toLocaleString() })}
        </span>
        <span>
          {selection.count
            ? t("selected_count", { count: selection.count })
            : t("drag_hint")}
        </span>
      </footer>

      {hoverCard && !menu && (
        <CardHoverPreview
          anchor={hoverCard}
          ws={ws}
          onEnter={() => {
            pointerInPopover.current = true;
            clearHoverTimers();
          }}
          onLeave={() => {
            pointerInPopover.current = false;
            scheduleHoverClose();
          }}
          onOpenStudio={(p) => {
            dismissHover();
            onCard(p);
          }}
          onQuickLook={(p) => {
            dismissHover();
            onQuickLook(p);
          }}
        />
      )}
      {menu && (
        <FileMenu
          menu={menu}
          ws={ws}
          action={action}
          override={override}
          onCard={onCard}
          onQuickLook={onQuickLook}
          onDetails={setDetail}
        />
      )}
      {detail && (
        <FileDetails detail={detail} t={t} close={() => setDetail(null)} />
      )}
    </div>
  );
}
