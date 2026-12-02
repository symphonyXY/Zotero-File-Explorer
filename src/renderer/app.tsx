// 主窗协调：文献列表、抽屉、设置和多草稿工作室共用一个工作区。
import { useEffect, useRef, useState } from "react";
import { NotebookPen } from "lucide-react";
import { identity, type Paper, type Draft } from "../shared/models";
import { useWorkspace } from "./features/use-workspace";
import { TitleBar } from "./components/title-bar";
import { OperationStatus } from "./components/operation-status";
import { Button } from "./components/controls";
import { Sidebar } from "./features/sidebar";
import { Toolbar } from "./features/toolbar";
import { PaperTable } from "./features/paper-table";
import { useTableSelection } from "./features/table-selection";
import { Inspector } from "./features/inspector";
import { toolbarFileAction } from "./features/toolbar-selection";
import { Studio, type StudioTab } from "./features/studio";
import { Settings } from "./features/settings";
import { Quick } from "./features/quick";
import { LocalDraftQueue } from "./features/local-drafts";
export function App() {
  const ws = useWorkspace(),
    [settingsOpen, setSettingsOpen] = useState(false),
    selection = useTableSelection(ws),
    [inspected, setInspected] = useState<Paper | null>(null),
    [tabs, setTabs] = useState<StudioTab[]>([]),
    [active, setActive] = useState(""),
    [studio, setStudio] = useState(false),
    [narrowViewport] = useState(() => window.matchMedia("(max-width: 1250px)")),
    [narrow, setNarrow] = useState(narrowViewport.matches),
    [drawerOpen, setDrawerOpen] = useState(false),
    searchRef = useRef<HTMLInputElement>(null),
    [drafts] = useState(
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
  const quick = location.hash === "#quick";
  useEffect(() => {
    const resize = (event: MediaQueryListEvent) => {
      setNarrow(event.matches);
      setDrawerOpen(false);
    };
    narrowViewport.addEventListener("change", resize);
    return () => narrowViewport.removeEventListener("change", resize);
  }, [narrowViewport]);
  const current =
    ws.rows.find((p) => inspected && identity(p) === identity(inspected)) ??
    null;
  const selectedRows = selection.loadedSelection;
  const intent = toolbarFileAction(selectedRows);
  const fileAction =
    intent === "inspect" && selection.count > 1 ? "verify" : intent;
  const inspectorOpen = narrow ? drawerOpen : ws.settings.inspector;
  const setInspector = (open: boolean) => {
    if (narrow) setDrawerOpen(open);
    else
      void ws.saveSettings({ ...ws.settings, inspector: open }).catch(ws.fail);
  };
  const copy = () => {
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
  };
  const openCard = async (p: Paper) => {
    setDrawerOpen(false);
    const id = identity(p);
    if (tabs.some((v) => identity(v.paper) === id)) {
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
  };
  const update = (paper: Paper, draft: Draft) => {
    setTabs((old) =>
      old.map((v) =>
        identity(v.paper) === identity(paper) ? { ...v, draft } : v,
      ),
    );
    const { instance, library, key } = paper;
    drafts.edit({ instance, library, key }, draft);
  };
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
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (
        quick ||
        settingsOpen ||
        drawerOpen ||
        document.getElementById("root")?.inert
      )
        return;
      const editing =
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        (e.target as HTMLElement).isContentEditable;
      if (e.ctrlKey && e.key.toLowerCase() === "f") {
        e.preventDefault();
        setStudio(false);
        requestAnimationFrame(() => searchRef.current?.focus());
        document.documentElement.classList.add("ctrl-f-pressed");
        setTimeout(
          () => document.documentElement.classList.remove("ctrl-f-pressed"),
          180,
        );
      }
      if (e.ctrlKey && e.key.toLowerCase() === "c" && !editing && !studio) {
        e.preventDefault();
        copy();
      }
      if (e.ctrlKey && e.key === ",") {
        e.preventDefault();
        setSettingsOpen(true);
      }
      if (e.key === "Escape" && studio) setStudio(false);
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  });
  if (quick) return <Quick ws={ws} />;
  return (
    <div className="app-shell">
      <div className="ambient" aria-hidden="true">
        <i />
        <i />
        <i />
      </div>
      {ws.settings.sidebar && (
        <Sidebar ws={ws} openSettings={() => setSettingsOpen(true)} />
      )}
      <div className="main-shell">
        <TitleBar
          openSettings={() => setSettingsOpen(true)}
          t={ws.t}
          toggleSide={() => {
            const next = { ...ws.settings, sidebar: !ws.settings.sidebar };
            ws.setSettings(next);
            void ws.saveSettings(next).catch(ws.fail);
          }}
          inspectorOpen={!studio && inspectorOpen}
          toggleInspector={
            studio ? undefined : () => setInspector(!inspectorOpen)
          }
        />
        {tabs.length > 0 && !studio && (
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
        <div className="library-layout" hidden={studio}>
          <main className="library-main glass">
            <Toolbar
              ws={ws}
              selected={selection.count > 0 && ws.token !== undefined}
              fileAction={fileAction}
              searchRef={searchRef}
              copy={copy}
              card={() => {
                const p = selectedRows[0]?.paper;
                if (p) void openCard(p);
              }}
            />
            <PaperTable
              ws={ws}
              selection={selection}
              onInspect={setInspected}
              onCard={(p) => void openCard(p)}
            />
          </main>
          {!studio && inspectorOpen && (
            <Inspector
              paper={current}
              ws={ws}
              onCard={(p) => void openCard(p)}
              drawer={narrow}
              onClose={() => setInspector(false)}
            />
          )}
        </div>
        <div className="studio-container" hidden={!studio}>
          <Studio
            ws={ws}
            tabs={tabs}
            setTabs={setTabs}
            active={active}
            visible={studio && !settingsOpen}
            setActive={setActive}
            back={() => setStudio(false)}
            update={update}
            flushDraft={(paper) => drafts.flush(identity(paper))}
          />
        </div>
        <OperationStatus
          feedback={ws.feedback}
          receipt={ws.receipt}
          retryCopy={ws.retryCopy}
          t={ws.t}
          retry={() => {
            if (ws.feedback.retry === "copy") void ws.retryCopy();
            else if (ws.feedback.retry === "search") ws.retrySearch();
            else void ws.sync();
          }}
        />
      </div>
      {settingsOpen && (
        <Settings ws={ws} close={() => setSettingsOpen(false)} />
      )}
    </div>
  );
}
