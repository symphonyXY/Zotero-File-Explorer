// 多卡挂起：每个标签独立保存草稿、选中的附件及冲突基准。
import { useEffect, useRef, useState } from "react";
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
export interface StudioTab {
  paper: Paper;
  draft: Draft | null;
  candidates: RecordItem[];
  restored: boolean;
}
export function Studio({
  ws,
  tabs,
  setTabs,
  active,
  setActive,
  back,
  update,
  flushDraft,
}: {
  ws: Workspace;
  tabs: StudioTab[];
  setTabs: React.Dispatch<React.SetStateAction<StudioTab[]>>;
  active: string;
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
    [conflict, setConflict] = useState<Draft | null>(null),
    [confirmDiscard, setConfirmDiscard] = useState(false),
    [ratio, setRatio] = useState(50),
    textRef = useRef<HTMLTextAreaElement>(null),
    bodyRef = useRef<HTMLDivElement>(null);
  const text = useDebounced(tab?.draft?.text ?? "", 100);
  useEffect(() => {
    setConflict(null);
    setConfirmDiscard(false);
    setModuleOpen(false);
  }, [active, mode]);
  const choose = async (key: string) => {
    if (!tab) return;
    try {
      const draft = await window.zfe.call<Draft>("card-read", {
        target: tab.paper,
        key,
      });
      update(tab.paper, draft);
    } catch (e) {
      ws.fail(e);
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
    if (!tab?.draft || saving) return;
    setSaving(true);
    try {
      await flushDraft(tab.paper);
      const saved = await window.zfe.call<Draft>("card-save", {
        target: tab.paper,
        draft: tab.draft,
      });
      setTabs((all) =>
        all.map((v) =>
          identity(v.paper) === active ? { ...v, draft: saved } : v,
        ),
      );
      ws.notify({ kind: "success", message: "card_saved" });
      ws.refresh();
    } catch (e: any) {
      ws.fail(e, "save");
      if (e.message === "card_conflict") {
        try {
          setConflict(
            await window.zfe.call("card-read", {
              target: tab.paper,
              key: tab.draft.attachment,
            }),
          );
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
              }
            : v,
        ),
      );
      setConflict(null);
      setConfirmDiscard(false);
    } catch (e) {
      ws.fail(e);
    } finally {
      setSaving(false);
    }
  };
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void save();
      }
    };
    window.addEventListener("keydown", key);
    const off = window.zfe.onEvent((e) => {
      if (e.type === "retry-save") void save();
    });
    return () => {
      window.removeEventListener("keydown", key);
      off();
    };
  });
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
            <button onClick={() => setActive(identity(v.paper))}>
              <NotebookPen size={14} />
              <span>{v.paper.title}</span>
              <i />
            </button>
            <button
              aria-label={t("close_tab")}
              onClick={() => {
                const rest = tabs.filter((a) => a !== v);
                setTabs(rest);
                if (identity(v.paper) === active) {
                  if (rest.length) setActive(identity(rest[0].paper));
                  else back();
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
            onClick={() => {
              void window.zfe
                .call("text-copy", tab.draft?.text ?? "")
                .then(() =>
                  ws.notify({ kind: "success", message: "card_copied" }),
                )
                .catch(ws.fail);
            }}
          >
            <Copy size={16} />
          </IconButton>
          <Button
            primary
            busy={saving}
            disabled={!tab.draft}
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
            <Button key={c.key} onClick={() => void choose(c.key)}>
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
            <span className="draft-status">
              <span />
              {t("draft_protected")}
            </span>
          </div>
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
            />
          )}
          {conflict && (
            <div className="conflict-panel">
              <h3>{t("card_current")}</h3>
              <p>{t("card_merge_hint")}</p>
              <pre>{conflict.text}</pre>
              <Button
                onClick={() => {
                  update(tab.paper, {
                    ...tab.draft!,
                    baseMd5: conflict.baseMd5,
                    confirmedKeys: conflict.confirmedKeys,
                    creating: false,
                  });
                  setConflict(null);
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
