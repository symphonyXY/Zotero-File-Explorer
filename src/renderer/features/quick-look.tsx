// 空格键 Quick Look 记忆大卡：Apple 弹簧展层，支持 ↑/↓ 连翻已读文章、E 进工作台与 Enter 开 PDF。
import { useEffect, useRef, useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  ExternalLink,
  NotebookPen,
  Star,
  X,
} from "lucide-react";
import { identity, type Paper } from "../../shared/models";
import type { Workspace } from "./use-workspace";
import { Button, IconButton, Keycap } from "../components/controls";
import { useFocusScope } from "../components/focus-scope";
import { Markdown } from "../components/markdown";
import { ZoteroClues } from "./zotero-clues";

export function QuickLook({
  paper,
  ws,
  onClose,
  onOpenStudio,
  onStep,
}: {
  paper: Paper;
  ws: Workspace;
  onClose: () => void;
  onOpenStudio: (p: Paper) => void;
  onStep: (delta: -1 | 1) => void;
}) {
  const { t } = ws;
  const scope = useRef<HTMLDivElement>(null);
  const [text, setText] = useState("");
  const paperId = identity(paper);

  useFocusScope(scope, onClose);

  useEffect(() => {
    let alive = true;
    setText("");
    void window.zfe
      .call<{ draftText: string | null; zoteroText: string | null }>(
        "card-peek",
        { target: paper },
      )
      .then((res) => {
        if (alive) setText(res.draftText ?? res.zoteroText ?? "");
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [paperId]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement
      )
        return;
      if (e.key === "ArrowUp") {
        e.preventDefault();
        onStep(-1);
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        onStep(1);
      } else if (e.key === " ") {
        e.preventDefault();
        onClose();
      } else if (e.key.toLowerCase() === "e" && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        onClose();
        onOpenStudio(paper);
      } else if (e.key === "Enter" && !e.ctrlKey && target === scope.current) {
        e.preventDefault();
        void ws.files("open", [paper]);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, onOpenStudio, onStep, paper, ws]);

  return (
    <div className="modal-backdrop quicklook-backdrop" onClick={onClose}>
      <article
        ref={scope}
        tabIndex={-1}
        className="quicklook-sheet glass-rim"
        role="dialog"
        aria-modal="true"
        aria-label={paper.title}
        onClick={(e) => e.stopPropagation()}
      >
        <header className="quicklook-header">
          <div className="quicklook-meta">
            <span>
              {[paper.venue, paper.year].filter(Boolean).join(" · ") ||
                t("preview_label")}
            </span>
            {paper.readingStatus && (
              <span className={`status-pill ${paper.readingStatus} active`}>
                {t("card_status_" + paper.readingStatus)}
              </span>
            )}
            {(paper.importance ?? 0) > 0 && (
              <span className="quicklook-stars">
                {Array.from({ length: paper.importance ?? 0 }).map((_, i) => (
                  <Star key={i} size={12} fill="currentColor" />
                ))}
              </span>
            )}
          </div>
          <div className="quicklook-nav">
            <IconButton label={t("copy_previous")} onClick={() => onStep(-1)}>
              <ChevronUp size={16} />
            </IconButton>
            <IconButton label={t("copy_next")} onClick={() => onStep(1)}>
              <ChevronDown size={16} />
            </IconButton>
            <IconButton
              data-close-button="true"
              label={t("close")}
              onClick={onClose}
            >
              <X size={16} />
            </IconButton>
          </div>
        </header>

        <div className="quicklook-body">
          <h2>{paper.title}</h2>
          <p className="quicklook-authors">{paper.authors || "—"}</p>

          {paper.tldr && (
            <div className="quicklook-tldr">
              <strong>{t("card_tldr_label")}</strong>
              <p>{paper.tldr}</p>
            </div>
          )}

          {(paper.cardKeywords?.length ?? 0) > 0 && (
            <div className="quicklook-keywords">
              {paper.cardKeywords!.map((k) => (
                <span key={k} className="tag">
                  {k}
                </span>
              ))}
            </div>
          )}

          <div className="quicklook-markdown">
            {text ? (
              <Markdown text={text} />
            ) : (
              <p className="muted">{t("card_tldr_empty")}</p>
            )}
          </div>

          <ZoteroClues paper={paper} t={t} defaultOpen={!text} />
        </div>

        <footer className="quicklook-footer">
          <span className="quicklook-shortcuts">
            <Keycap>↑</Keycap>
            <Keycap>↓</Keycap> {t("card_quick_look_hint")}
          </span>
          <div className="inline-actions">
            <Button
              disabled={!paper.primary}
              onClick={() => void ws.files("open", [paper])}
            >
              <ExternalLink size={14} />
              {t("card_original")}
            </Button>
            <Button
              primary
              onClick={() => {
                onClose();
                onOpenStudio(paper);
              }}
            >
              <NotebookPen size={14} />
              {t("open_studio")}
            </Button>
          </div>
        </footer>
      </article>
    </div>
  );
}
