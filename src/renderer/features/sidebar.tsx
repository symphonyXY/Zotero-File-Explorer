// macOS 27 通边液态玻璃侧边栏：统一 14px 导航字号、顶部可拖窗、O(N) 分类索引与平滑调宽。
import { useMemo, useState, type CSSProperties } from "react";
import {
  Library,
  Star,
  Folder,
  ChevronRight,
  Languages,
  TriangleAlert,
  Search,
  RefreshCw,
  BookOpen,
  Sparkles,
} from "lucide-react";
import type { Collection } from "../../shared/models";
import type { Workspace } from "./use-workspace";
import { Button, glow } from "../components/controls";

export function Sidebar({ ws }: { ws: Workspace }) {
  const { t, meta, filters, setFilters, settings } = ws;
  const [folded, setFolded] = useState<Set<string>>(new Set());
  const [dragWidth, setDragWidth] = useState<number | null>(null);
  const width = dragWidth ?? settings.sidebarWidth;

  // O(N) 预索引多级分类树，消除每次渲染 O(N²) 全量过滤。
  const childrenMap = useMemo(() => {
    const map = new Map<string, Collection[]>();
    for (const c of meta.collections) {
      const key = `${c.library}::${c.parent}`;
      const list = map.get(key) ?? [];
      list.push(c);
      map.set(key, list);
    }
    return map;
  }, [meta.collections]);

  const nav = (
    key: string,
    icon: React.ReactNode,
    selected: boolean,
    action: () => void,
    count?: number,
  ) => (
    <button
      type="button"
      className={`side-item glass-rim ${selected ? "active" : ""}`}
      onPointerMove={glow}
      onClick={action}
    >
      {icon}
      <span>{t(key)}</span>
      {count !== undefined && <b>{count.toLocaleString()}</b>}
    </button>
  );

  const choose = (
    library = "",
    collection = "",
    mode = "all",
    starred = false,
    needsCard = false,
  ) =>
    setFilters((f) => ({
      ...f,
      library,
      collection,
      mode,
      starred,
      needsCard,
    }));

  const toggle = (key: string) =>
    setFolded((old) => {
      const next = new Set(old);
      next.has(key) ? next.delete(key) : next.add(key);
      return next;
    });

  const tree = (
    library: string,
    parent: string,
    seen: Set<string> = new Set(),
    depth = 0,
  ): React.ReactNode =>
    (childrenMap.get(`${library}::${parent}`) ?? [])
      .filter((c) => !seen.has(c.key))
      .map((c) => {
        const nodeKey = library + c.key;
        const hasKids = (childrenMap.get(`${library}::${c.key}`)?.length ?? 0) > 0;
        const active =
          filters.library === library && filters.collection === c.key;
        return (
          <div
            key={c.key}
            className="collection-node"
            style={{ "--depth": depth } as CSSProperties}
          >
            <div className={`collection-line ${active ? "active" : ""}`}>
              <button
                type="button"
                className="tree-toggle"
                onClick={() => toggle(nodeKey)}
                aria-label={c.name}
                aria-expanded={!folded.has(nodeKey)}
                style={{ visibility: hasKids ? "visible" : "hidden" }}
              >
                <ChevronRight
                  size={12}
                  className={!folded.has(nodeKey) ? "expanded" : ""}
                />
              </button>
              <button
                type="button"
                className="collection-name"
                onClick={() => choose(library, c.key)}
              >
                <Folder size={15} />
                <span>{c.name}</span>
              </button>
            </div>
            {hasKids &&
              !folded.has(nodeKey) &&
              tree(library, c.key, new Set([...seen, c.key]), depth + 1)}
          </div>
        );
      });

  return (
    <aside className="sidebar glass glass-rim" style={{ width }}>
      <div className="brand">
        <img
          src={new URL("../../../assets/icons/app.png", import.meta.url).href}
          alt=""
        />
        <strong>{t("brand_title")}</strong>
      </div>
      <div className="side-scroll">
        <div className="side-label">{t("workspace")}</div>
        <nav>
          {nav(
            "all",
            <Library size={16} />,
            filters.mode === "all" &&
              !filters.library &&
              !filters.starred &&
              !filters.needsCard,
            () => choose(),
            meta.count,
          )}
          {nav(
            "starred_papers",
            <Star size={16} />,
            filters.starred && !filters.needsCard,
            () => choose("", "", "all", true, false),
          )}
          {nav(
            "needs_card",
            <Sparkles size={16} />,
            Boolean(filters.needsCard),
            () => choose("", "", "all", false, true),
          )}
        </nav>

        <div className="side-label">{t("navigation")}</div>
        {meta.libraries.map((l) => (
          <section key={l.id} className="library-branch">
            <div
              className={`collection-line ${filters.library === l.id && !filters.collection ? "active" : ""}`}
            >
              <button
                type="button"
                className="tree-toggle"
                onClick={() => toggle(l.id)}
                aria-expanded={!folded.has(l.id)}
                aria-label={l.name}
              >
                <ChevronRight
                  size={13}
                  className={!folded.has(l.id) ? "expanded" : ""}
                />
              </button>
              <button
                type="button"
                className={`collection-name ${filters.library === l.id && !filters.collection ? "active" : ""}`}
                onClick={() => choose(l.id)}
              >
                <BookOpen size={15} />
                <span>{l.id === "user:0" ? t("personal") : l.name}</span>
              </button>
            </div>
            {!folded.has(l.id) && (
              <div>
                {tree(l.id, "")}
                <button
                  type="button"
                  className={`side-item unfiled ${filters.library === l.id && filters.collection === "__unfiled__" ? "active" : ""}`}
                  onClick={() => choose(l.id, "__unfiled__")}
                >
                  <Folder size={15} />
                  <span>{t("unfiled")}</span>
                </button>
              </div>
            )}
          </section>
        ))}

        <div className="side-label">{t("tools")}</div>
        {nav(
          "review",
          <TriangleAlert size={16} />,
          filters.mode === "review",
          () => choose("", "", "review"),
        )}
        {nav(
          "translated",
          <Languages size={16} />,
          filters.mode === "translated",
          () => choose("", "", "translated"),
        )}
        {nav(
          "errors",
          <TriangleAlert size={16} />,
          filters.mode === "errors",
          () => choose("", "", "errors"),
        )}
      </div>

      <div className="side-bottom">
        <Button onClick={() => void window.zfe.call("quick")}>
          <Search size={15} />
          <span>{t("quick")}</span>
          <small>{settings.hotkey}</small>
        </Button>
        <div className="side-tools">
          <Button
            onClick={() => void ws.sync(true)}
            disabled={ws.feedback.kind === "busy"}
          >
            <RefreshCw size={14} />
            <span>{t("rebuild")}</span>
          </Button>
        </div>
      </div>

      <div
        className="sidebar-resizer"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId))
            setDragWidth(Math.max(180, Math.min(380, Math.round(e.clientX))));
        }}
        onPointerUp={(e) => {
          if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
          e.currentTarget.releasePointerCapture(e.pointerId);
          const nextW = dragWidth ?? width;
          setDragWidth(null);
          if (nextW !== settings.sidebarWidth) {
            void ws
              .saveSettings({ ...settings, sidebarWidth: nextW })
              .catch(ws.fail);
          }
        }}
      />
    </aside>
  );
}
