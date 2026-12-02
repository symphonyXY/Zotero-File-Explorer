// 呈现分块、分屏和阅读视图，负责光标插入、选区与分隔条交互。
import { useRef } from "react";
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
} from "lucide-react";
import { identity } from "../../shared/models";
import {
  appendCardSection,
  formatPaperMetadataBlock,
} from "../../shared/cards";
import { CardBlocks } from "./card-blocks";
import { CardTools } from "./card-tools";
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
  const { t } = ws;
  const { draft } = tab;
  if (!draft) return null;
  const active = identity(tab.paper);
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
    const section = formatPaperMetadataBlock(
      tab.paper,
      ws.settings.language === "en",
    );
    if (mode === "split") format("\n\n" + section);
    else changeText(appendCardSection(draft.text, section));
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
          disabled={saving}
          initial={draft.creating && !tab.restored}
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
          <Button onClick={acceptCurrentBase}>{t("use_current_base")}</Button>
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
            text={draft.text}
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
                <span>Markdown</span>
              </div>
              <textarea
                ref={textRef}
                spellCheck={false}
                aria-label={t("card_markdown")}
                value={draft.text}
                disabled={saving}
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
            <Markdown text={text} />
          </article>
        )}
      </div>
    </>
  );
}
