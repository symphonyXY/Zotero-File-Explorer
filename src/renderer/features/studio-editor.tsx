// 工作室编辑区：顶部置顶 3 秒记忆锚点条、Zotero 线索面板、分块/分屏/阅读模式与离线 AI 回填。
import { useRef, useState } from "react";
import {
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
  Star,
  Plus,
  X,
} from "lucide-react";
import { identity, type ReadingStatus } from "../../shared/models";
import {
  appendCardSection,
  applyCardMeta,
  buildAiRecallPrompt,
  extractCardMeta,
  formatPaperMetadataBlock,
  formatZoteroCluesSection,
  parseAiRecallPaste,
} from "../../shared/cards";
import { CardBlocks } from "./card-blocks";
import { CardTools } from "./card-tools";
import { ZoteroClues } from "./zotero-clues";
import { Button, IconButton } from "../components/controls";
import { Markdown } from "../components/markdown";
import type { Workspace } from "./use-workspace";
import type { StudioTab } from "./use-studio-cards";

export function StudioEditor({
  ws,
  tab,
  mode,
  saving,
  changeText,
  flushDraft,
  acceptCurrentBase,
  text,
  ratio,
  setRatio,
  moduleOpen,
  setModuleOpen,
  templateOpen,
  setTemplateOpen,
}: {
  ws: Workspace;
  tab: StudioTab;
  mode: string;
  saving: boolean;
  changeText: (text: string) => void;
  flushDraft?: () => void;
  acceptCurrentBase: () => void;
  text: string;
  ratio: number;
  setRatio: (ratio: number) => void;
  moduleOpen: boolean;
  setModuleOpen: (open: boolean) => void;
  templateOpen: boolean;
  setTemplateOpen: (open: boolean) => void;
}) {
  const textRef = useRef<HTMLTextAreaElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const [kwInput, setKwInput] = useState("");
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteRaw, setPasteRaw] = useState("");
  const { t } = ws;
  const english = ws.settings.language === "en";
  const { draft } = tab;
  if (!draft) return null;
  const active = identity(tab.paper);
  const meta = extractCardMeta(draft.text, { fallbackBody: !draft.creating });

  const patchMeta = (patch: Partial<typeof meta>) => {
    changeText(applyCardMeta(draft.text, patch));
  };

  const format = (before: string, after = "") => {
    const area = textRef.current;
    if (!area) return;
    const start = area.selectionStart;
    const end = area.selectionEnd;
    changeText(
      draft.text.slice(0, start) +
        before +
        draft.text.slice(start, end) +
        after +
        draft.text.slice(end),
    );
    requestAnimationFrame(() => {
      area.focus();
      area.setSelectionRange(start + before.length, end + before.length);
    });
  };

  const metadata = () => {
    const section = formatPaperMetadataBlock(tab.paper, english);
    if (mode === "split") format("\n\n" + section);
    else changeText(appendCardSection(draft.text, section));
  };

  const importClues = () => {
    const section = formatZoteroCluesSection(tab.paper, english);
    if (mode === "split") format("\n\n" + section);
    else changeText(appendCardSection(draft.text, section));
    ws.notify({ kind: "success", message: "card_clues_imported" });
  };

  const copyAiPrompt = () => {
    const prompt = buildAiRecallPrompt(tab.paper, english);
    void window.zfe
      .call("text-copy", prompt)
      .then(() =>
        ws.notify({ kind: "success", message: "card_ai_prompt_copied" }),
      )
      .catch(ws.fail);
  };

  const applyAiPaste = () => {
    if (!pasteRaw.trim()) return;
    const parsed = parseAiRecallPaste(pasteRaw);
    changeText(parsed.text);
    setPasteRaw("");
    setPasteOpen(false);
    ws.notify({ kind: "success", message: "card_paste_ai_applied" });
  };

  const addKeyword = () => {
    const val = kwInput.trim();
    if (!val || meta.keywords.includes(val) || meta.keywords.length >= 12) {
      setKwInput("");
      return;
    }
    patchMeta({ keywords: [...meta.keywords, val] });
    setKwInput("");
  };

  return (
    <>
      {mode !== "read" && (
        <CardTools
          key={active}
          ws={ws}
          text={draft.text}
          change={changeText}
          metadata={metadata}
          importClues={importClues}
          copyAiPrompt={copyAiPrompt}
          toggleAiPaste={() => setPasteOpen((v) => !v)}
          disabled={saving}
          initial={draft.creating && !tab.restored}
          moduleOpen={moduleOpen}
          setModuleOpen={setModuleOpen}
          open={templateOpen}
          setOpen={setTemplateOpen}
        />
      )}

      {pasteOpen && mode !== "read" && (
        <div className="ai-paste-box studio-paste-box">
          <div className="ai-paste-head">
            <strong>{t("card_paste_ai_title")}</strong>
            <IconButton label={t("close")} onClick={() => setPasteOpen(false)}>
              <X size={14} />
            </IconButton>
          </div>
          <p>{t("card_paste_ai_hint")}</p>
          <textarea
            rows={5}
            value={pasteRaw}
            placeholder="---\ntldr: ...\n---"
            onChange={(e) => setPasteRaw(e.target.value)}
          />
          <div className="inline-actions">
            <Button primary disabled={!pasteRaw.trim()} onClick={applyAiPaste}>
              {t("card_paste_ai_apply")}
            </Button>
            <Button onClick={() => setPasteOpen(false)}>{t("cancel")}</Button>
          </div>
        </div>
      )}

      {tab.conflict && (
        <div className="conflict-panel">
          <h3>{t("card_current")}</h3>
          <p>{t("card_merge_hint")}</p>
          <pre>{tab.conflict.text}</pre>
          <Button onClick={acceptCurrentBase}>{t("use_current_base")}</Button>
        </div>
      )}

      {/* 置顶 3 秒记忆锚点条：随时改一句话总结、阅读状态、重要度与记忆关键词 */}
      {mode === "blocks" && (
        <div className="studio-recall-strip">
          <div className="studio-recall-tldr">
            <span className="recall-field-label">{t("card_tldr_label")}</span>
            <input
              value={meta.tldr}
              disabled={saving}
              placeholder={t("card_tldr_placeholder")}
              onBlur={() => flushDraft?.()}
              onChange={(e) => patchMeta({ tldr: e.target.value })}
            />
          </div>
          <div className="studio-recall-controls">
            <div className="status-pills" role="group" aria-label={t("status")}>
              {(["unread", "skimmed", "deep"] as ReadingStatus[]).map((st) => (
                <button
                  key={st}
                  type="button"
                  disabled={saving}
                  className={`status-pill ${st} ${meta.readingStatus === st ? "active" : ""}`}
                  aria-pressed={meta.readingStatus === st}
                  onClick={() => patchMeta({ readingStatus: st })}
                >
                  {t("card_status_" + st)}
                </button>
              ))}
            </div>
            <div className="importance-stars" role="group" aria-label={t("card_importance")}>
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  type="button"
                  disabled={saving}
                  className={`imp-star ${n <= meta.importance ? "lit" : ""}`}
                  aria-label={`${t("card_importance")} ${n}`}
                  onClick={() =>
                    patchMeta({ importance: meta.importance === n ? 0 : n })
                  }
                >
                  <Star
                    size={13}
                    fill={n <= meta.importance ? "currentColor" : "none"}
                  />
                </button>
              ))}
            </div>
            <div className="recall-keywords compact">
              {meta.keywords.map((kw) => (
                <span key={kw} className="recall-kw">
                  <span>{kw}</span>
                  <button
                    type="button"
                    className="kw-remove"
                    aria-label={t("close")}
                    onClick={() =>
                      patchMeta({
                        keywords: meta.keywords.filter((k) => k !== kw),
                      })
                    }
                  >
                    <X size={11} />
                  </button>
                </span>
              ))}
              {meta.keywords.length < 12 && (
                <form
                  className="kw-add-form"
                  onSubmit={(e) => {
                    e.preventDefault();
                    addKeyword();
                  }}
                >
                  <input
                    value={kwInput}
                    maxLength={36}
                    placeholder={t("card_keywords_placeholder")}
                    onChange={(e) => setKwInput(e.target.value)}
                  />
                  {kwInput.trim() && (
                    <button type="submit" aria-label={t("add")}>
                      <Plus size={12} />
                    </button>
                  )}
                </form>
              )}
            </div>
          </div>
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
          <div className="blocks-pane-wrap">
            <CardBlocks
              key={active}
              text={draft.text}
              change={changeText}
              disabled={saving}
              t={t}
              insertModule={() => {
                setModuleOpen(true);
                bodyRef.current?.scrollTo({ top: 0, behavior: "smooth" });
              }}
            />
            <div className="studio-clues-footer">
              <ZoteroClues
                paper={tab.paper}
                t={t}
                onImport={importClues}
              />
            </div>
          </div>
        )}

        {mode === "split" && (
          <>
            <div className="editor-pane">
              <div className="markdown-toolbar">
                {(
                  [
                    ["format_heading", Heading1, "# ", ""],
                    ["format_heading2", Heading2, "## ", ""],
                    ["format_bold", Bold, "**", "**"],
                    ["format_italic", Italic, "*", "*"],
                    ["format_code", Code, "`", "`"],
                    ["format_quote", Quote, "\n> ", ""],
                    ["format_codeblock", CodeXml, "\n```\n", "\n```\n"],
                    ["format_list", List, "\n- ", ""],
                    ["format_todo", CheckSquare, "\n- [ ] ", ""],
                    [
                      "format_table",
                      Table,
                      "\n| " +
                        t("format_column") +
                        " 1 | " +
                        t("format_column") +
                        " 2 |\n| --- | --- |\n|  |  |\n",
                      "",
                    ],
                    ["format_divider", Minus, "\n\n---\n", ""],
                  ] as const
                ).map(([label, Icon, before, after]) => (
                  <IconButton
                    key={label}
                    disabled={saving}
                    label={t(label)}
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
              </div>
              <textarea
                ref={textRef}
                spellCheck={false}
                aria-label={t("card_markdown")}
                value={draft.text}
                disabled={saving}
                onKeyDown={(e) => {
                  if (e.ctrlKey && e.key.toLowerCase() === "b") {
                    e.preventDefault();
                    format("**", "**");
                  } else if (e.ctrlKey && e.key.toLowerCase() === "i") {
                    e.preventDefault();
                    format("*", "*");
                  }
                }}
                onBlur={() => flushDraft?.()}
                onChange={(e) => changeText(e.target.value)}
              />
            </div>
            <div
              className="split-handle"
              role="separator"
              aria-label={t("card_split")}
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === "ArrowLeft") setRatio(Math.max(25, ratio - 2));
                if (e.key === "ArrowRight") setRatio(Math.min(70, ratio + 2));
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
            {mode === "read" && meta.tldr && (
              <div className="quicklook-tldr read-tldr">
                <strong>{t("card_tldr_label")}</strong>
                <p>{meta.tldr}</p>
              </div>
            )}
            <Markdown text={text} />
          </article>
        )}
      </div>
    </>
  );
}
