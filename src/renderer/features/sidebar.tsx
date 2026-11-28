import { useState, type CSSProperties } from "react";
import {
  Library,
  Star,
  Folder,
  ChevronRight,
  Languages,
  TriangleAlert,
  Settings,
  Search,
  RefreshCw,
  BookOpen,
} from "lucide-react";
import type { Collection } from "../../shared/models";
import type { Workspace } from "./use-workspace";
import { Button, glow } from "../components/controls";
export function Sidebar({
  ws,
  openSettings,
}: {
  ws: Workspace;
  openSettings: () => void;
}) {
  const { t, meta, filters, setFilters, settings } = ws,
    [folded, setFolded] = useState<Set<string>>(new Set());
  const nav = (
    key: string,
    icon: React.ReactNode,
    selected: boolean,
    action: () => void,
    count?: number,
  ) => (
    <button
      className={`side-item glow ${selected ? "active" : ""}`}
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
  ) => setFilters((f) => ({ ...f, library, collection, mode, starred }));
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
    meta.collections
      .filter(
        (c) => c.library === library && c.parent === parent && !seen.has(c.key),
      )
      .map((c) => (
        <div
          key={c.key}
          className="collection-node"
          style={{ "--depth": depth } as CSSProperties}
        >
          <div
            className={`collection-line ${filters.library === library && filters.collection === c.key ? "active" : ""}`}
          >
            <button
              className="tree-toggle"
              onClick={() => toggle(library + c.key)}
              aria-label={c.name}
              aria-expanded={!folded.has(library + c.key)}
            >
              <ChevronRight
                size={12}
                className={!folded.has(library + c.key) ? "expanded" : ""}
              />
            </button>
            <button
              className="collection-name"
              onClick={() => choose(library, c.key)}
            >
              <Folder size={14} />
              <span>{c.name}</span>
            </button>
          </div>
          {!folded.has(library + c.key) &&
            tree(library, c.key, new Set([...seen, c.key]), depth + 1)}
        </div>
      ));
  return (
    <aside className="sidebar glass" style={{ width: settings.sidebarWidth }}>
      <div className="brand">
        <img
          src={new URL("../../../assets/icons/app.png", import.meta.url).href}
        />
        <div>
          <strong>文献 / Papers</strong>
          <small>{t("subtitle")}</small>
        </div>
      </div>
      <div className="side-scroll">
        <div className="side-label">{t("workspace")}</div>
        <nav>
          {nav(
            "all",
            <Library size={17} />,
            filters.mode === "all" && !filters.library && !filters.starred,
            () => choose(),
            meta.count,
          )}
          {nav("starred_papers", <Star size={17} />, filters.starred, () =>
            choose("", "", "all", true),
          )}
        </nav>
        <div className="side-label">{t("navigation")}</div>
        {meta.libraries.map((l) => (
          <section key={l.id} className="library-branch">
            <div className="collection-line">
              <button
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
                className={`collection-name ${filters.library === l.id && !filters.collection ? "active" : ""}`}
                onClick={() => choose(l.id)}
              >
                <BookOpen size={16} />
                <span>{l.id === "user:0" ? t("personal") : l.name}</span>
              </button>
            </div>
            {!folded.has(l.id) && (
              <div>
                {tree(l.id, "")}
                <button
                  className="side-item unfiled"
                  onClick={() => choose(l.id, "__unfiled__")}
                >
                  <Folder size={14} />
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
          {t("quick")}
          <small>{settings.hotkey}</small>
        </Button>
        <div className="side-tools">
          <Button
            onClick={() => void ws.sync(true)}
            disabled={ws.feedback.kind === "busy"}
          >
            <RefreshCw size={14} />
            {t("rebuild")}
          </Button>
          <Button onClick={openSettings} aria-label={t("settings")}>
            <Settings size={16} />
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
            ws.setSettings({
              ...settings,
              sidebarWidth: Math.max(180, Math.min(360, e.clientX)),
            });
        }}
        onPointerUp={(e) => {
          e.currentTarget.releasePointerCapture(e.pointerId);
          void ws.saveSettings(ws.settings).catch(ws.fail);
        }}
      />
    </aside>
  );
}
