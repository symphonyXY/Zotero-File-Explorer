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
import { PaperTable, rowRef, type TableRow } from "./features/paper-table";
import { Inspector } from "./features/inspector";
import { Studio, type StudioTab } from "./features/studio";
import { Settings } from "./features/settings";
import { Quick } from "./features/quick";
export function App() {
  const ws = useWorkspace(),
    [settingsOpen, setSettingsOpen] = useState(false),
    [selected, setSelected] = useState<Set<string>>(new Set()),
    [inspected, setInspected] = useState<Paper | null>(null),
    [tabs, setTabs] = useState<StudioTab[]>([]),
    [active, setActive] = useState(""),
    [studio, setStudio] = useState(false),
    searchRef = useRef<HTMLInputElement>(null),
    flat = useRef<TableRow[]>([]),
    draftTimers = useRef(
      new Map<
        string,
        { timer: ReturnType<typeof setTimeout>; paper: Paper; draft: Draft }
      >(),
    );
  const quick = location.hash === "#quick";
  const current =
    ws.rows.find((p) => inspected && identity(p) === identity(inspected)) ??
    null;
  const selectedRefs = () =>
    flat.current.filter((r) => selected.has(r.id)).map(rowRef);
  const copy = () => void ws.files("copy", selectedRefs());
  const openCard = async (p: Paper) => {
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
          : [...old, { ...session, paper: p }],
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
    const id = identity(paper),
      pending = draftTimers.current.get(id);
    clearTimeout(pending?.timer);
    const timer = setTimeout(() => {
      draftTimers.current.delete(id);
      void window.zfe
        .call("draft", { target: paper, draft })
        .catch(() =>
          ws.notify({ kind: "error", message: "draft_flush_error" }),
        );
    }, 180);
    draftTimers.current.set(id, { timer, paper, draft });
  };
  const flushDraft = async (paper: Paper) => {
    const id = identity(paper),
      pending = draftTimers.current.get(id);
    if (!pending) return;
    clearTimeout(pending.timer);
    draftTimers.current.delete(id);
    await window.zfe.call("draft", {
      target: pending.paper,
      draft: pending.draft,
    });
  };
  useEffect(() => {
    const flush = () => {
      for (const { timer, paper, draft } of draftTimers.current.values()) {
        clearTimeout(timer);
        void window.zfe
          .call("draft", { target: paper, draft })
          .catch(() =>
            ws.notify({ kind: "error", message: "draft_flush_error" }),
          );
      }
      draftTimers.current.clear();
    };
    const off = window.zfe.onEvent((e) => {
      if (e.type === "flush") flush();
    });
    window.addEventListener("beforeunload", flush);
    return () => {
      flush();
      off();
      window.removeEventListener("beforeunload", flush);
    };
  }, []);
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (quick || settingsOpen) return;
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
          toggleInspector={() =>
            void ws
              .saveSettings({
                ...ws.settings,
                inspector: !ws.settings.inspector,
              })
              .catch(ws.fail)
          }
        />
        {tabs.length > 0 && !studio && (
          <div className="resume-strip">
            <Button onClick={() => setStudio(true)}>
              <NotebookPen size={14} />
              {ws.t("studio")}
              <span className="badge">{tabs.length}</span>
            </Button>
            <span>{ws.t("draft_protected")}</span>
          </div>
        )}
        <div className="library-layout" hidden={studio}>
          <main className="library-main glass">
            <Toolbar
              ws={ws}
              selected={selected.size > 0}
              searchRef={searchRef}
              copy={copy}
              card={() => {
                const p = flat.current.find((r) => selected.has(r.id))?.paper;
                if (p) void openCard(p);
              }}
            />
            <PaperTable
              ws={ws}
              selection={selected}
              setSelection={setSelected}
              onInspect={setInspected}
              onCard={(p) => void openCard(p)}
              onRows={(r) => {
                flat.current = r;
              }}
            />
          </main>
          {ws.settings.inspector && (
            <Inspector
              paper={current}
              ws={ws}
              onCard={(p) => void openCard(p)}
            />
          )}
        </div>
        <div className="studio-container" hidden={!studio}>
          <Studio
            ws={ws}
            tabs={tabs}
            setTabs={setTabs}
            active={active}
            setActive={setActive}
            back={() => setStudio(false)}
            update={update}
            flushDraft={flushDraft}
          />
        </div>
        <OperationStatus
          feedback={ws.feedback}
          t={ws.t}
          retry={() => {
            if (ws.feedback.retry === "save")
              window.dispatchEvent(
                new KeyboardEvent("keydown", { key: "s", ctrlKey: true }),
              );
            else if (ws.feedback.retry === "copy") copy();
            else if (ws.feedback.retry === "search") ws.refresh();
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
