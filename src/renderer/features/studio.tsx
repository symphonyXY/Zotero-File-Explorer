// 多卡挂起：每个标签独立保存草稿、选中的附件及冲突基准。
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  X,
  Copy,
  Save,
  Bold,
  Italic,
  Code,
  CodeXml,
  Quote,
  Table,
  List,
  Heading1,
  Heading2,
  Minus,
  CheckSquare,
  NotebookPen,
  RotateCcw,
} from "lucide-react";
import type { Paper, Draft, RecordItem } from "../../shared/models";
import { identity } from "../../shared/models";
import {
  appendCardSection,
  formatPaperMetadataBlock,
} from "../../shared/cards";
import { CardBlocks } from "./card-blocks";
import { CardTools } from "./card-tools";
import {
  Button,
  IconButton,
  Segmented,
  useDebounced,
} from "../components/controls";
import { Markdown } from "../components/markdown";
import type { Workspace } from "./use-workspace";
import type { LocalStatus } from "./local-drafts";
export interface StudioTab {
  paper: Paper;
  draft: Draft | null;
  candidates: RecordItem[];
  restored: boolean;
  localStatus?: LocalStatus;
  conflict?: Draft;
  saveError?: string;
}
export function Studio({
  ws,
  tabs,
  setTabs,
  active,
  visible,
  setActive,
  back,
  update,
  flushDraft,
}: {
  ws: Workspace;
  tabs: StudioTab[];
  setTabs: React.Dispatch<React.SetStateAction<StudioTab[]>>;
  active: string;
  visible: boolean;
  setActive: (id: string) => void;
  back: () => void;
  update: (paper: Paper, draft: Draft) => void;
  flushDraft: (paper: Paper) => Promise<void>;
}) {
  const { t } = ws,
    tab = tabs.find((v) => identity(v.paper) === active),
    [mode, setMode] = useState("blocks"),
    [moduleOpen, setModuleOpen] = useState(false),
    [saving, setSaving] = useState(false),
    [templateOpen, setTemplateOpen] = useState(false),
    [confirmDiscard, setConfirmDiscard] = useState(false),
    [ratio, setRatio] = useState(50),
    editableCard = useRef(""),
    textRef = useRef<HTMLTextAreaElement>(null),
    bodyRef = useRef<HTMLDivElement>(null);
  const text = useDebounced(tab?.draft?.text ?? "", 100);
  useEffect(() => {
    setConfirmDiscard(false);
    setModuleOpen(false);
    setTemplateOpen(false);
  }, [active, mode]);
  const patchTab = (id: string, patch: Partial<StudioTab>) =>
    setTabs((all) =>
      all.map((v) => (identity(v.paper) === id ? { ...v, ...patch } : v)),
    );
  const editable = !!(
    visible &&
    tab?.draft &&
    mode !== "read" &&
    !confirmDiscard &&
    !templateOpen &&
    !moduleOpen &&
    !tab.conflict &&
    tab.paper.library === "user:0" &&
    tab.paper.instance === ws.meta.instance
  );
  const canSave = editable && !saving;
  useLayoutEffect(() => {
    editableCard.current = editable ? active : "";
  }, [editable, active]);
  const copyMarkdown = (draft: Draft) => {
    void window.zfe
      .call("text-copy", draft.text)
      .then(() => ws.notify({ kind: "success", message: "card_copied" }))
      .catch(ws.fail);
  };
  const choose = async (key: string) => {
    if (!tab) return;
    setSaving(true);
    try {
      const draft = await window.zfe.call<Draft>("card-read", {
        target: tab.paper,
        key,
      });
      update(tab.paper, draft);
    } catch (e) {
      ws.fail(e);
    } finally {
      setSaving(false);
    }
  };
  const changeText = (value: string) => {
    if (tab?.draft) update(tab.paper, { ...tab.draft, text: value });
  };
  const metadata = () => {
    if (!tab?.draft) return;
    const section = formatPaperMetadataBlock(
      tab.paper,
      ws.settings.language === "en",
    );
    if (mode === "split") format("\n\n" + section);
    else changeText(appendCardSection(tab.draft.text, section));
  };
  const save = async () => {
    if (
      !tab?.draft ||
      !canSave ||
      document.hidden ||
      document.getElementById("root")?.inert
    )
      return;
    setSaving(true);
    patchTab(active, { saveError: undefined });
    try {
      try {
        await flushDraft(tab.paper);
      } catch {
        // The local writer retains the text and exposes retry on this tab.
        return;
      }
      if (
        editableCard.current !== active ||
        document.hidden ||
        document.getElementById("root")?.inert
      )
        return;
      const saved = await window.zfe.call<Draft>("card-save", {
        target: tab.paper,
        draft: tab.draft,
      });
      patchTab(active, {
        draft: saved,
        localStatus: undefined,
        restored: false,
      });
      ws.notify({ kind: "success", message: "card_saved" });
      ws.refresh();
    } catch (e: any) {
      patchTab(active, { saveError: e.message });
      if (e.message === "card_conflict") {
        try {
          patchTab(active, {
            conflict: await window.zfe.call("card-read", {
              target: tab.paper,
              key: tab.draft.attachment,
            }),
          });
        } catch (error) {
          ws.fail(error);
        }
      }
    } finally {
      setSaving(false);
    }
  };
  const reload = async () => {
    if (!tab) return;
    setSaving(true);
    try {
      await flushDraft(tab.paper);
      const session = await window.zfe.call("card-open", {
        target: tab.paper,
        reload: true,
      });
      setTabs((all) =>
        all.map((v) =>
          identity(v.paper) === active
            ? {
                ...v,
                draft: session.draft,
                candidates: session.candidates,
                restored: false,
                localStatus: undefined,
                conflict: undefined,
                saveError: undefined,
              }
            : v,
        ),
      );
      setConfirmDiscard(false);
    } catch (e) {
      ws.fail(e);
    } finally {
      setSaving(false);
    }
  };
  useLayoutEffect(() => {
    if (!canSave) return;
    const key = (e: KeyboardEvent) => {
      if (
        !e.defaultPrevented &&
        !e.isComposing &&
        !e.altKey &&
        !e.shiftKey &&
        e.ctrlKey &&
        e.key.toLowerCase() === "s"
      ) {
        e.preventDefault();
        void save();
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  useEffect(() => {
    if (tab || !visible) return;
    if (tabs.length) setActive(identity(tabs[0].paper));
    else back();
  }, [tab, tabs, visible, back, setActive]);
  const format = (before: string, after = "") => {
    const area = textRef.current;
    if (!area || !tab?.draft) return;
    const start = area.selectionStart,
      end = area.selectionEnd,
      d = tab.draft;
    update(tab.paper, {
      ...d,
      text:
        d.text.slice(0, start) +
        before +
        d.text.slice(start, end) +
        after +
        d.text.slice(end),
    });
    requestAnimationFrame(() => {
      area.focus();
      area.setSelectionRange(start + before.length, end + before.length);
    });
  };
  if (!tab) return null;
  return (
    <section className="studio">
      <div className="workbench-tabs">
        <button className="back-btn" onClick={back}>
          <ArrowLeft size={15} />
          {t("back_library")}
        </button>
        {tabs.map((v) => (
          <div
            key={identity(v.paper)}
            className={`workbench-tab ${identity(v.paper) === active ? "active" : ""}`}
          >
            <button
              onClick={() => setActive(identity(v.paper))}
              title={v.localStatus && t("draft_" + v.localStatus)}
            >
              <NotebookPen size={14} />
              <span>{v.paper.title}</span>
              {v.localStatus && (
                <small data-status={v.localStatus}>
                  {t("draft_" + v.localStatus)}
                </small>
              )}
            </button>
            <button
              aria-label={t("close_tab")}
              disabled={saving}
              onClick={async () => {
                const id = identity(v.paper);
                try {
                  await flushDraft(v.paper);
                  setTabs((all) => all.filter((a) => identity(a.paper) !== id));
                  void window.zfe
                    .call("card-close", { target: v.paper })
                    .catch(ws.fail);
                } catch {
                  setActive(id);
                }
              }}
            >
              <X size={12} />
            </button>
          </div>
        ))}
      </div>
      <div className="studio-header">
        <div>
          <div className="eyebrow">ORIGIN WORKBENCH</div>
          <h2>{tab.paper.title}</h2>
          <p>{t(tab.restored ? "card_restored" : "card_studio_hint")}</p>
        </div>
        <div className="studio-actions">
          <IconButton
            label={t("card_discard")}
            disabled={saving}
            onClick={() => setConfirmDiscard(!confirmDiscard)}
          >
            <RotateCcw size={15} />
          </IconButton>
          <IconButton
            label={t("card_copy_markdown")}
            disabled={!tab.draft}
            onClick={() => tab.draft && copyMarkdown(tab.draft)}
          >
            <Copy size={16} />
          </IconButton>
          <Button
            primary
            busy={saving}
            disabled={!canSave}
            onClick={() => void save()}
          >
            <Save size={15} />
            {t("card_save")}
          </Button>
        </div>
      </div>
      {confirmDiscard && (
        <div className="conflict-panel">
          <p>{t("card_confirm_discard")}</p>
          <div className="inline-actions">
            <Button onClick={() => setConfirmDiscard(false)}>
              {t("cancel")}
            </Button>
            <Button busy={saving} onClick={() => void reload()}>
              {t("confirm")}
            </Button>
          </div>
        </div>
      )}
      {!tab.draft ? (
        <div className="card-picker">
          <h3>{t("card_choice")}</h3>
          {tab.candidates.map((c) => (
            <Button
              key={c.key}
              disabled={saving}
              onClick={() => void choose(c.key)}
            >
              {c.title} · {c.filename} · {c.key}
            </Button>
          ))}
        </div>
      ) : (
        <>
          <div className="studio-mode">
            <Segmented
              value={mode}
              onChange={setMode}
              items={[
                { id: "blocks", label: t("card_blocks") },
                { id: "split", label: t("card_split") },
                { id: "read", label: t("card_read") },
              ]}
            />
            <span
              className="draft-status"
              role="status"
              data-status={tab.localStatus}
            >
              {tab.localStatus && <span />}
              {t(
                tab.localStatus
                  ? "draft_" + tab.localStatus
                  : tab.draft.creating
                    ? "draft_unedited"
                    : "draft_source",
              )}
            </span>
          </div>
          {tab.localStatus === "failed" && (
            <div className="conflict-panel">
              <p>{t("card_draft_error")}</p>
              <div className="inline-actions">
                <Button
                  onClick={() => {
                    void flushDraft(tab.paper).catch(() => {});
                  }}
                >
                  {t("draft_retry")}
                </Button>
                <Button onClick={() => copyMarkdown(tab.draft!)}>
                  {t("draft_copy")}
                </Button>
              </div>
            </div>
          )}
          {tab.saveError && tab.localStatus !== "failed" && (
            <p className="conflict-panel" role="alert">
              {t(tab.saveError)}
            </p>
          )}
          {mode !== "read" && (
            <CardTools
              key={active}
              ws={ws}
              text={tab.draft.text}
              change={changeText}
              metadata={metadata}
              disabled={saving}
              initial={tab.draft.creating && !tab.restored}
              moduleOpen={moduleOpen}
              setModuleOpen={setModuleOpen}
              open={templateOpen}
              setOpen={setTemplateOpen}
            />
          )}
          {tab.conflict && (
            <div className="conflict-panel">
              <h3>{t("card_current")}</h3>
              <p>{t("card_merge_hint")}</p>
              <pre>{tab.conflict.text}</pre>
              <Button
                onClick={() => {
                  update(tab.paper, {
                    ...tab.draft!,
                    baseMd5: tab.conflict!.baseMd5,
                    confirmedKeys: tab.conflict!.confirmedKeys,
                    creating: false,
                  });
                  patchTab(active, {
                    conflict: undefined,
                    saveError: undefined,
                  });
                }}
              >
                {t("use_current_base")}
              </Button>
            </div>
          )}
          <div
            ref={bodyRef}
            className={`studio-body mode-${mode}`}
            style={{
              gridTemplateColumns:
                mode === "split" ? `${ratio}% 5px minmax(0,1fr)` : undefined,
            }}
          >
            {mode === "blocks" && (
              <CardBlocks
                key={active}
                text={tab.draft.text}
                change={changeText}
                disabled={saving}
                t={t}
                insertModule={() => {
                  setModuleOpen(true);
                  bodyRef.current?.scrollTo({ top: 0 });
                }}
              />
            )}
            {mode === "split" && (
              <>
                <div className="editor-pane">
                  <div className="markdown-toolbar">
                    {[
                      [Heading1, "# ", ""],
                      [Heading2, "## ", ""],
                      [Bold, "**", "**"],
                      [Italic, "*", "*"],
                      [Code, "`", "`"],
                      [Quote, "\n> ", ""],
                      [CodeXml, "\n```\n", "\n```\n"],
                      [List, "\n- ", ""],
                      [CheckSquare, "\n- [ ] ", ""],
                      [
                        Table,
                        "\n| " +
                          t("format_column") +
                          " 1 | " +
                          t("format_column") +
                          " 2 |\n| --- | --- |\n|  |  |\n",
                        "",
                      ],
                      [Minus, "\n\n---\n", ""],
                    ].map(([Icon, before, after]: any, i) => (
                      <IconButton
                        key={i}
                        disabled={saving}
                        label={t(
                          [
                            "format_heading",
                            "format_heading2",
                            "format_bold",
                            "format_italic",
                            "format_code",
                            "format_quote",
                            "format_codeblock",
                            "format_list",
                            "format_todo",
                            "format_table",
                            "format_divider",
                          ][i],
                        )}
                        onClick={() => format(before, after)}
                      >
                        <Icon size={15} />
                      </IconButton>
                    ))}
                    <IconButton
                      label={t("card_insert_metadata")}
                      disabled={saving}
                      onClick={metadata}
                    >
                      <NotebookPen size={15} />
                    </IconButton>
                    <span>Markdown</span>
                  </div>
                  <textarea
                    ref={textRef}
                    spellCheck={false}
                    aria-label={t("card_markdown")}
                    value={tab.draft.text}
                    disabled={saving}
                    onChange={(e) =>
                      update(tab.paper, { ...tab.draft!, text: e.target.value })
                    }
                  />
                </div>
                <div
                  className="split-handle"
                  role="separator"
                  aria-label={t("card_split")}
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "ArrowLeft")
                      setRatio(Math.max(25, ratio - 2));
                    if (e.key === "ArrowRight")
                      setRatio(Math.min(70, ratio + 2));
                  }}
                  onPointerDown={(e) =>
                    e.currentTarget.setPointerCapture(e.pointerId)
                  }
                  onPointerMove={(e) => {
                    if (
                      e.currentTarget.hasPointerCapture(e.pointerId) &&
                      bodyRef.current
                    ) {
                      const r = bodyRef.current.getBoundingClientRect();
                      setRatio(
                        Math.max(
                          25,
                          Math.min(70, ((e.clientX - r.left) / r.width) * 100),
                        ),
                      );
                    }
                  }}
                  onPointerUp={(e) =>
                    e.currentTarget.releasePointerCapture(e.pointerId)
                  }
                />
              </>
            )}
            {mode !== "blocks" && (
              <article className="preview-pane">
                <Markdown text={text} />
              </article>
            )}
          </div>
        </>
      )}
    </section>
  );
}
