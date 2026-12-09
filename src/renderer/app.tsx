// 主窗协调：macOS 27 通边液态侧栏、精简两层头部、零闪屏文献列表、记忆面板、空格大卡与懒加载工作室/设置。
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Copy, NotebookPen, RefreshCw } from "lucide-react";
import { identity, type Paper, type Draft } from "../shared/models";
import { useWorkspace } from "./features/use-workspace";
import { TitleBar } from "./components/title-bar";
import { OperationStatus } from "./components/operation-status";
import { Button } from "./components/controls";
import { installSpecularRimTracker } from "./components/physics";
import { Sidebar } from "./features/sidebar";
import { Toolbar } from "./features/toolbar";
import { PaperTable } from "./features/paper-table";
import { useTableSelection } from "./features/table-selection";
import { Inspector } from "./features/inspector";
import { toolbarFileAction } from "./features/toolbar-selection";
import { Quick } from "./features/quick";
import { QuickLook } from "./features/quick-look";
import { LocalDraftQueue } from "./features/local-drafts";
import type { StudioTab } from "./features/use-studio-cards";

const Studio = lazy(() =>
  import("./features/studio").then((m) => ({ default: m.Studio })),
);
const Settings = lazy(() =>
  import("./features/settings").then((m) => ({ default: m.Settings })),
);

export function App() {
  const quick = location.hash === "#quick";
  const ws = useWorkspace();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const selection = useTableSelection(ws);
  const [inspected, setInspected] = useState<Paper | null>(null);
  const [quickLook, setQuickLook] = useState<Paper | null>(null);
  const [tableScrolled, setTableScrolled] = useState(false);
  const [tabs, setTabs] = useState<StudioTab[]>([]);
  const [active, setActive] = useState("");
  const [studio, setStudio] = useState(false);
  const showStudio = studio && tabs.length > 0;

  // 所有速览卡标签关闭后自动退出工作室状态，绝不停留在空白「速览卡工作室」。
  useEffect(() => {
    if (studio && tabs.length === 0) {
      setStudio(false);
      setActive("");
    }
  }, [studio, tabs.length]);
  const [narrowViewport] = useState(() =>
    window.matchMedia("(max-width: 1250px)"),
  );
  const [narrow, setNarrow] = useState(narrowViewport.matches);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);

  const [drafts] = useState(
    () =>
      new LocalDraftQueue(
        (target, draft) => window.zfe.call("draft", { target, draft }),
        (id, localStatus) =>
          setTabs((all) =>
            all.map((tab) =>
              identity(tab.paper) === id ? { ...tab, localStatus } : tab,
            ),
          ),
      ),
  );

  // 安装全局单监听 1px 玻璃镜面折光亮边追踪器
  useEffect(() => installSpecularRimTracker(), []);

  useEffect(() => {
    const resize = (event: MediaQueryListEvent) => {
      setNarrow(event.matches);
      setDrawerOpen(false);
    };
    narrowViewport.addEventListener("change", resize);
    return () => narrowViewport.removeEventListener("change", resize);
  }, [narrowViewport]);

  // 防抖刷新期间保留已选中论文的速览面板内容，不再闪空成「选择一篇文献」。
  const current = useMemo(() => {
    if (!inspected) return null;
    const id = identity(inspected);
    return (
      ws.displayRows.find((p) => identity(p) === id) ??
      (ws.searching ? inspected : null)
    );
  }, [inspected, ws.displayRows, ws.searching]);

  const activeQuickLook = useMemo(() => {
    if (!quickLook) return null;
    const id = identity(quickLook);
    return ws.displayRows.find((p) => identity(p) === id) ?? quickLook;
  }, [quickLook, ws.displayRows]);

  const selectedRows = selection.loadedSelection;
  const intent = toolbarFileAction(selectedRows);
  const fileAction =
    intent === "inspect" && selection.count > 1 ? "verify" : intent;
  const inspectorOpen = narrow ? drawerOpen : ws.settings.inspector;

  const setInspector = useCallback(
    (open: boolean) => {
      if (narrow) setDrawerOpen(open);
      else
        void ws.saveSettings({ ...ws.settings, inspector: open }).catch(ws.fail);
    },
    [narrow, ws],
  );

  const copy = useCallback(() => {
    if (fileAction === "inspect") {
      setInspected(selectedRows[0].paper);
      if (narrow) setDrawerOpen(true);
      else {
        const focusFile = () =>
          requestAnimationFrame(() =>
            document
              .querySelector<HTMLButtonElement>(
                '#paper-inspector [data-available="true"] button',
              )
              ?.focus(),
          );
        if (inspectorOpen) focusFile();
        else
          void ws
            .saveSettings({ ...ws.settings, inspector: true })
            .then(focusFile)
            .catch(ws.fail);
      }
      return;
    }
    void selection.act("copy");
  }, [fileAction, inspectorOpen, narrow, selectedRows, selection, ws]);

  const openCard = useCallback(
    async (p: Paper) => {
      setDrawerOpen(false);
      setQuickLook(null);
      const id = identity(p);
      let alreadyOpen = false;
      setTabs((cur) => {
        alreadyOpen = cur.some((v) => identity(v.paper) === id);
        return cur;
      });
      if (alreadyOpen) {
        setActive(id);
        setStudio(true);
        return;
      }
      ws.notify({ kind: "busy", message: "card_loading" });
      try {
        const session = await window.zfe.call("card-open", { target: p });
        setTabs((old) =>
          old.some((v) => identity(v.paper) === id)
            ? old
            : [
                ...old,
                {
                  ...session,
                  paper: p,
                  localStatus: session.restored ? "saved" : undefined,
                },
              ],
        );
        setActive(id);
        setStudio(true);
        ws.notify({
          kind: "success",
          message: session.restored ? "card_restored" : "card_loaded",
        });
      } catch (e) {
        ws.fail(e);
      }
    },
    [ws],
  );

  // 处理来自快捷搜索窗「打开记忆卡」的跨窗联动请求
  useEffect(() => {
    if (quick) return;
    return window.zfe.onEvent((e) => {
      if (e.type !== "open-card" || !e.data) return;
      void window.zfe
        .call<{ paper?: Paper }>("card-peek", { target: e.data })
        .then((res) => {
          if (res?.paper) {
            setInspected(res.paper);
            void openCard(res.paper);
          }
        })
        .catch(() => {});
    });
  }, [openCard, quick]);

  const update = useCallback(
    (paper: Paper, draft: Draft) => {
      setTabs((old) =>
        old.map((v) =>
          identity(v.paper) === identity(paper) ? { ...v, draft } : v,
        ),
      );
      const { instance, library, key } = paper;
      drafts.edit({ instance, library, key }, draft);
    },
    [drafts],
  );

  const stepQuickLook = useCallback(
    (delta: -1 | 1) => {
      if (!activeQuickLook || !ws.displayRows.length) return;
      const idx = ws.displayRows.findIndex(
        (p) => identity(p) === identity(activeQuickLook),
      );
      if (idx < 0) return;
      const nextIdx = Math.max(
        0,
        Math.min(ws.displayRows.length - 1, idx + delta),
      );
      const target = ws.displayRows[nextIdx];
      if (target) {
        setQuickLook(target);
        setInspected(target);
      }
    },
    [activeQuickLook, ws.displayRows],
  );

  useEffect(() => {
    if (quick) return;
    const onUnload = () => {
      void drafts.flushAll();
    };
    window.addEventListener("beforeunload", onUnload);
    return () => window.removeEventListener("beforeunload", onUnload);
  }, [drafts, quick]);

  useEffect(() => {
    if (quick) return;
    const root = document.getElementById("root")!;
    return window.zfe.onEvent(async (e) => {
      if (e.type === "quit-cancelled") root.inert = false;
      if (e.type !== "flush") return;
      root.inert = true;
      const failed = await drafts.flushAll();
      if (failed.length) {
        root.inert = false;
        setSettingsOpen(false);
        setActive(failed[0]);
        setStudio(true);
      }
      try {
        await window.zfe.call("draft-flushed", {
          requestId: e.data.requestId,
          ok: !failed.length,
        });
      } catch (error) {
        root.inert = false;
        ws.fail(error);
      }
    });
  }, [drafts, quick, ws.fail]);

  const shortcutState = useRef({
    quick,
    settingsOpen,
    drawerOpen,
    quickLookOpen: Boolean(activeQuickLook),
    studio: showStudio,
    copy,
  });
  shortcutState.current = {
    quick,
    settingsOpen,
    drawerOpen,
    quickLookOpen: Boolean(activeQuickLook),
    studio: showStudio,
    copy,
  };

  // 全局快捷键仅绑定一次，避免每次渲染反复解绑重绑监听。
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const s = shortcutState.current;
      if (
        s.quick ||
        s.settingsOpen ||
        s.drawerOpen ||
        s.quickLookOpen ||
        document.getElementById("root")?.inert
      )
        return;
      const editing =
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        (e.target as HTMLElement)?.isContentEditable;
      if (e.ctrlKey && e.key.toLowerCase() === "f" && !s.studio) {
        e.preventDefault();
        requestAnimationFrame(() => searchRef.current?.focus());
        document.documentElement.classList.add("ctrl-f-pressed");
        setTimeout(
          () => document.documentElement.classList.remove("ctrl-f-pressed"),
          180,
        );
      }
      if (e.ctrlKey && e.key.toLowerCase() === "c" && !editing && !s.studio) {
        e.preventDefault();
        s.copy();
      }
      if (e.ctrlKey && e.key === ",") {
        e.preventDefault();
        setSettingsOpen(true);
      }
      if (e.key === "Escape" && !e.defaultPrevented && s.studio)
        setStudio(false);
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  if (quick) return <Quick ws={ws} />;

  // 动态顶栏主标题：精确反映当前所选分类、文献库或视图，不再写死「全部文献」。
  const headingTitle = (() => {
    const f = ws.filters;
    if (f.needsCard) return ws.t("needs_card");
    if (f.starred) return ws.t("starred_papers");
    if (f.mode !== "all") return ws.t(f.mode);
    if (f.collection === "__unfiled__") return ws.t("unfiled");
    if (f.collection) {
      const col = ws.meta.collections.find(
        (c) => c.library === f.library && c.key === f.collection,
      );
      if (col) return col.name;
    }
    if (f.library) {
      if (f.library === "user:0") return ws.t("personal");
      const lib = ws.meta.libraries.find((l) => l.id === f.library);
      if (lib) return lib.name;
    }
    return ws.t("all");
  })();

  const selectedReady = selection.count > 0 && ws.token !== undefined;
  const headerActions = !showStudio ? (
    <>
      <Button
        primary={fileAction === "copy" || fileAction === "inspect"}
        magnetic
        onClick={copy}
        disabled={!selectedReady}
      >
        <Copy size={14} />
        {ws.t(fileAction === "inspect" ? "inspect_attachments" : "copy_files")}
      </Button>
      <Button
        magnetic
        onClick={() => {
          const p = selectedRows[0]?.paper ?? current;
          if (p) void openCard(p);
        }}
        disabled={!selectedReady && !current}
      >
        <NotebookPen size={14} />
        {ws.t("card_state")}
      </Button>
      <Button
        primary={ws.loaded && !ws.meta.count}
        magnetic
        busy={ws.feedback.kind === "busy" && ws.feedback.message === "syncing"}
        onClick={() => void ws.sync()}
      >
        <RefreshCw size={14} />
        {ws.t("refresh")}
      </Button>
    </>
  ) : undefined;

  return (
    <div className="app-shell">
      <div className="ambient" aria-hidden="true" />
      {ws.settings.sidebar && <Sidebar ws={ws} />}
      <div className="main-shell">
        <TitleBar
          openSettings={() => setSettingsOpen(true)}
          t={ws.t}
          maximized={ws.maximized}
          sidebarOpen={ws.settings.sidebar}
          title={showStudio ? ws.t("studio") : headingTitle}
          countText={
            showStudio
              ? undefined
              : ws.t("results_count", {
                  count: ws.displayTotal.toLocaleString(),
                })
          }
          actions={headerActions}
          toggleSide={() => {
            const next = { ...ws.settings, sidebar: !ws.settings.sidebar };
            ws.setSettings(next);
            void ws.saveSettings(next).catch(ws.fail);
          }}
          inspectorOpen={!showStudio && inspectorOpen}
          toggleInspector={
            showStudio ? undefined : () => setInspector(!inspectorOpen)
          }
        />

        {tabs.length > 0 && !showStudio && (
          <div className="resume-strip">
            <Button onClick={() => setStudio(true)}>
              <NotebookPen size={14} />
              {ws.t("studio")}
              <span className="badge">{tabs.length}</span>
            </Button>
            {tabs
              .filter((tab) => tab.localStatus === "failed")
              .map((tab) => (
                <Button
                  key={identity(tab.paper)}
                  onClick={() => {
                    setActive(identity(tab.paper));
                    setStudio(true);
                  }}
                >
                  {tab.paper.title} · {ws.t("draft_failed")}
                </Button>
              ))}
          </div>
        )}

        <div className="library-layout" hidden={showStudio}>
          <main
            className="library-main"
            data-scrolled={tableScrolled ? "true" : undefined}
          >
            <Toolbar ws={ws} searchRef={searchRef} />
            <PaperTable
              ws={ws}
              selection={selection}
              onInspect={setInspected}
              onCard={(p) => void openCard(p)}
              onQuickLook={(p) => setQuickLook(p)}
              onScrolledChange={setTableScrolled}
            />
          </main>
          {!showStudio && inspectorOpen && (
            <Inspector
              paper={current}
              ws={ws}
              onCard={(p) => void openCard(p)}
              onQuickLook={(p) => setQuickLook(p)}
              drawer={narrow}
              onClose={() => setInspector(false)}
            />
          )}
        </div>

        <div className="studio-container" hidden={!showStudio}>
          {tabs.length > 0 && (
            <Suspense fallback={null}>
              <Studio
                ws={ws}
                tabs={tabs}
                setTabs={setTabs}
                active={active}
                visible={showStudio && !settingsOpen}
                setActive={setActive}
                back={() => setStudio(false)}
                update={update}
                flushDraft={(paper) => drafts.flush(identity(paper))}
              />
            </Suspense>
          )}
        </div>

        <OperationStatus
          feedback={ws.feedback}
          receipt={ws.receipt}
          retryCopy={ws.retryCopy}
          dismiss={ws.dismissFeedback}
          t={ws.t}
          retry={() => {
            if (ws.feedback.retry === "copy") void ws.retryCopy();
            else if (ws.feedback.retry === "search") ws.retrySearch();
            else void ws.sync();
          }}
        />
      </div>

      {activeQuickLook && !showStudio && (
        <QuickLook
          paper={activeQuickLook}
          ws={ws}
          onClose={() => setQuickLook(null)}
          onOpenStudio={(p) => void openCard(p)}
          onStep={stepQuickLook}
        />
      )}

      {settingsOpen && (
        <Suspense fallback={null}>
          <Settings ws={ws} close={() => setSettingsOpen(false)} />
        </Suspense>
      )}
    </div>
  );
}
