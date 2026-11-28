import { useEffect, useState } from "react";
import {
  Copy,
  ExternalLink,
  MapPin,
  Star,
  FileText,
  NotebookPen,
  X,
} from "lucide-react";
import type { Paper } from "../../shared/models";
import { identity } from "../../shared/models";
import type { Workspace } from "./use-workspace";
import { Button, IconButton, glow } from "../components/controls";
import { Markdown } from "../components/markdown";
export function Inspector({
  paper,
  ws,
  onCard,
}: {
  paper: Paper | null;
  ws: Workspace;
  onCard: (p: Paper) => void;
}) {
  const { t } = ws,
    [preview, setPreview] = useState(""),
    [error, setError] = useState("");
  useEffect(() => {
    let current = true;
    setPreview("");
    setError("");
    if (paper)
      void window.zfe
        .call<string>("preview", paper)
        .then((v) => {
          if (current) setPreview(v);
        })
        .catch((e) => {
          if (current) setError(e.message);
        });
    return () => {
      current = false;
    };
  }, [paper ? identity(paper) : "", paper?.cardState, ws.meta.lastSync]);
  return (
    <aside className="inspector">
      <div className="inspector-head">
        <span>{t("inspector")}</span>
        <IconButton
          label={t("inspector_hide")}
          onClick={() =>
            void ws
              .saveSettings({ ...ws.settings, inspector: false })
              .catch(ws.fail)
          }
        >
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
            <span>
              {paper.year || "—"} ·{" "}
              {paper.type.slice(1).toUpperCase() || "PAPER"}
            </span>
            <IconButton
              label={t(paper.starred ? "star_remove" : "star_add")}
              onClick={() =>
                void window.zfe
                  .call("star", { target: paper, starred: !paper.starred })
                  .catch(ws.fail)
              }
            >
              <Star size={16} fill={paper.starred ? "currentColor" : "none"} />
            </IconButton>
          </div>
          <h2>{paper.title}</h2>
          <p className="paper-authors">{paper.authors || "—"}</p>
          <Button
            className="doi-button"
            disabled={!paper.doi}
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
            <span>{paper.doi || t("no_doi")}</span>
          </Button>
          <div className="tag-list">
            {paper.tags.map((tag) => (
              <button
                key={tag}
                className="tag"
                onClick={() => ws.setFilters({ ...ws.filters, tag })}
              >
                {tag}
              </button>
            ))}
          </div>
          <div className="section-heading">
            <h3>{t("all_attachments")}</h3>
            <span>
              {paper.attachments.filter((a) => a.state !== "excluded").length}
            </span>
          </div>
          {paper.attachments
            .filter((a) => a.state !== "excluded")
            .map((a) => (
              <article
                className="attachment-card glow"
                key={a.key}
                onPointerMove={glow}
              >
                <div className="attachment-title">
                  <FileText size={20} />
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
            ))}
          <div className="section-heading">
            <h3>{t("preview_label")}</h3>
            <NotebookPen size={14} />
          </div>
          <div className="inline-preview">
            {preview ? (
              <Markdown text={preview} />
            ) : (
              <p>{t(error || "no_preview")}</p>
            )}
          </div>
          <Button
            className="studio-open"
            onClick={() => onCard(paper)}
            disabled={paper.library !== "user:0"}
          >
            <NotebookPen size={15} />
            {t("open_studio")}
          </Button>
        </div>
      )}
    </aside>
  );
}
