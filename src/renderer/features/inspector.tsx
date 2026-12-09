// 右侧记忆速览面板：支持自由拖宽，置顶展示 3 秒记忆速览卡，下方有序收纳原件附件与 Zotero 线索。
import { useLayoutEffect, useRef, useState } from "react";
import {
  Copy,
  ExternalLink,
  MapPin,
  Star,
  FileText,
  X,
} from "lucide-react";
import type { Paper } from "../../shared/models";
import { sortAttachments } from "../../shared/classification";
import { appendCardSection, formatZoteroCluesSection } from "../../shared/cards";
import type { Workspace } from "./use-workspace";
import { Button, IconButton, glow } from "../components/controls";
import { RecallCardPanel } from "./recall-card-panel";
import { ZoteroClues } from "./zotero-clues";

export function Inspector({
  paper,
  ws,
  onCard,
  onQuickLook,
  onClose,
  drawer,
}: {
  paper: Paper | null;
  ws: Workspace;
  onCard: (p: Paper) => void;
  onQuickLook?: (p: Paper) => void;
  onClose: () => void;
  drawer: boolean;
}) {
  const { t, settings } = ws;
  const dialog = useRef<HTMLDialogElement>(null);
  const [dragWidth, setDragWidth] = useState<number | null>(null);
  const width = dragWidth ?? settings.inspectorWidth ?? 368;

  useLayoutEffect(() => {
    const element = dialog.current;
    if (!drawer || !element) return;
    const opener = document.activeElement as HTMLElement | null;
    element.showModal();
    return () => {
      element.close();
      opener?.focus({ preventScroll: true });
    };
  }, [drawer]);

  const importCluesToCard = async () => {
    if (!paper) return;
    try {
      const current = await window.zfe.call<{
        draftText?: string | null;
        zoteroText?: string | null;
      }>("card-peek", { target: paper });
      const base = current.draftText ?? current.zoteroText ?? "";
      const section = formatZoteroCluesSection(
        paper,
        settings.language === "en",
      );
      const merged = base ? appendCardSection(base, section) : section;
      await window.zfe.call("card-quick-save", {
        target: paper,
        text: merged,
      });
      ws.notify({ kind: "success", message: "card_clues_imported" });
    } catch (err) {
      ws.fail(err);
    }
  };

  const visibleAttachments = paper
    ? sortAttachments(
        paper.attachments.filter((a) => a.state !== "excluded"),
        paper.primary,
      )
    : [];

  const content = (
    <aside
      className="inspector"
      id="paper-inspector"
      style={drawer ? undefined : { width }}
    >
      {!drawer && (
        <div
          className="inspector-resizer"
          aria-hidden="true"
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            e.currentTarget.dataset.startX = String(e.clientX);
            e.currentTarget.dataset.startW = String(width);
          }}
          onPointerMove={(e) => {
            if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
            const startX = Number(e.currentTarget.dataset.startX);
            const startW = Number(e.currentTarget.dataset.startW);
            setDragWidth(
              Math.max(280, Math.min(540, Math.round(startW + (startX - e.clientX)))),
            );
          }}
          onPointerUp={(e) => {
            if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
            e.currentTarget.releasePointerCapture(e.pointerId);
            const nextW = dragWidth ?? width;
            setDragWidth(null);
            if (nextW !== settings.inspectorWidth) {
              void ws
                .saveSettings({ ...settings, inspectorWidth: nextW })
                .catch(ws.fail);
            }
          }}
        />
      )}
      <div className="inspector-head">
        <span id="inspector-label">{t("inspector")}</span>
        <IconButton label={t("inspector_hide")} onClick={onClose}>
          <X size={15} />
        </IconButton>
      </div>
      {!paper ? (
        <div className="inspector-empty">
          <FileText size={34} />
          <h3>{t("no_selection")}</h3>
          <p>{t("inspector_hint")}</p>
        </div>
      ) : (
        <div className="inspector-scroll">
          <div className="paper-label">
            <span className="paper-venue-line">
              {[paper.year, paper.venue, paper.type.slice(1).toUpperCase()]
                .filter(Boolean)
                .join(" · ")}
            </span>
            <IconButton
              label={t(paper.starred ? "star_remove" : "star_add")}
              className={paper.starred ? "starred-icon" : ""}
              onClick={() =>
                void window.zfe
                  .call("star", { target: paper, starred: !paper.starred })
                  .catch(ws.fail)
              }
            >
              <Star size={16} fill={paper.starred ? "currentColor" : "none"} />
            </IconButton>
          </div>
          <h2 id="inspector-title">{paper.title}</h2>
          <p className="paper-authors">{paper.authors || "—"}</p>

          {/* 1. 置顶 3 秒记忆速览卡（核心回想与原地快编区） */}
          <RecallCardPanel
            paper={paper}
            ws={ws}
            onOpenStudio={onCard}
            onQuickLook={onQuickLook}
          />

          {/* 2. 原件与附件快速操作 */}
          <div className="section-heading">
            <h3>{t("all_attachments")}</h3>
            <span>{visibleAttachments.length}</span>
          </div>
          {visibleAttachments.length === 0 ? (
            <p className="muted inspector-sub-empty">{t("no_attachments")}</p>
          ) : (
            visibleAttachments.map((a) => (
              <article
                className="attachment-card"
                key={a.key}
                data-available={a.status === "available"}
                aria-label={a.filename}
                onPointerMove={glow}
              >
                <div className="attachment-title">
                  <FileText size={18} />
                  <strong>{a.filename}</strong>
                </div>
                <div className="attachment-meta">
                  <span className="badge">{t(a.state)}</span>
                  <small>
                    {t(a.status)} · {(a.size / 1024 / 1024).toFixed(1)} MB
                  </small>
                </div>
                <div className="attachment-actions">
                  <IconButton
                    label={t("copy_files")}
                    onClick={() =>
                      void ws.files("copy", [{ ...paper, attachment: a.key }])
                    }
                  >
                    <Copy size={14} />
                  </IconButton>
                  <IconButton
                    label={t("open")}
                    onClick={() =>
                      void ws.files("open", [{ ...paper, attachment: a.key }])
                    }
                  >
                    <ExternalLink size={14} />
                  </IconButton>
                  <IconButton
                    label={t("reveal")}
                    onClick={() =>
                      void ws.files("reveal", [{ ...paper, attachment: a.key }])
                    }
                  >
                    <MapPin size={14} />
                  </IconButton>
                  {a.state === "original" && (
                    <button
                      type="button"
                      className="primary-link"
                      onClick={() =>
                        void window.zfe
                          .call("override", {
                            paper,
                            target: paper,
                            values: { primary: a.key },
                          })
                          .catch(ws.fail)
                      }
                    >
                      {t(paper.primary === a.key ? "is_primary" : "primary")}
                    </button>
                  )}
                </div>
              </article>
            ))
          )}

          {/* 3. Zotero 摘要与 PDF 高亮批注线索（仅在有线索时展示，避免空条占位） */}
          {(Boolean(paper.abstract) || (paper.clues?.length ?? 0) > 0) && (
            <ZoteroClues
              paper={paper}
              t={t}
              onImport={() => void importCluesToCard()}
            />
          )}

          {/* 4. DOI 与标签（无 DOI 且无标签时不留多余空栏） */}
          {(paper.doi || paper.tags.length > 0) && (
            <div className="inspector-meta-footer">
              {paper.doi && (
                <Button
                  className="doi-button"
                  onClick={() => {
                    void window.zfe
                      .call("text-copy", paper.doi)
                      .then(() =>
                        ws.notify({ kind: "success", message: "doi_copied" }),
                      )
                      .catch(ws.fail);
                  }}
                >
                  <Copy size={13} />
                  <span>{paper.doi}</span>
                </Button>
              )}
              {paper.tags.length > 0 && (
                <div className="tag-list">
                  {paper.tags.map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      className="tag"
                      onClick={() => {
                        ws.setFilters({ ...ws.filters, tag });
                        if (drawer) onClose();
                      }}
                    >
                      {tag}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </aside>
  );

  if (!drawer) return content;
  return (
    <dialog
      ref={dialog}
      className="inspector-drawer"
      aria-labelledby={
        paper ? "inspector-label inspector-title" : "inspector-label"
      }
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      {content}
    </dialog>
  );
}
