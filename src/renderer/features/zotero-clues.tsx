// Zotero 只读线索区：展示已有论文摘要、PDF 高亮批注与笔记，支持一键引入速览卡。
import { useState } from "react";
import { ChevronDown, ChevronRight, Highlighter, Sparkles } from "lucide-react";
import type { Paper } from "../../shared/models";
import { Button } from "../components/controls";

export function ZoteroClues({
  paper,
  t,
  onImport,
  defaultOpen = false,
}: {
  paper: Paper;
  t: (k: string, v?: any) => string;
  onImport?: () => void;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const clues = paper.clues ?? [];
  const hasAny = Boolean(paper.abstract) || clues.length > 0;

  return (
    <section className="clues-box">
      <div className="clues-header">
        <button
          type="button"
          className="clues-toggle"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
        >
          {open ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
          <Highlighter size={14} />
          <span>{t("card_clues_title")}</span>
          {hasAny && (
            <small className="clues-count">
              {(paper.abstract ? 1 : 0) + clues.length}
            </small>
          )}
        </button>
        {onImport && hasAny && (
          <Button className="clues-import-btn" onClick={onImport}>
            <Sparkles size={13} />
            {t("card_import_clues")}
          </Button>
        )}
      </div>
      {open && (
        <div className="clues-body">
          {!hasAny ? (
            <p className="clues-empty">{t("card_clues_empty")}</p>
          ) : (
            <>
              {paper.abstract && (
                <div className="clue-abstract">
                  <h4>{t("card_abstract_label")}</h4>
                  <p>{paper.abstract}</p>
                </div>
              )}
              {clues.length > 0 && (
                <div className="clue-list">
                  <h4>{t("card_highlights_label")}</h4>
                  <ul>
                    {clues.slice(0, 20).map((clue) => (
                      <li key={clue.key} className="clue-item">
                        {clue.color && (
                          <span
                            className="clue-dot"
                            style={{ background: clue.color }}
                            aria-hidden="true"
                          />
                        )}
                        <div className="clue-text">
                          {clue.text && <p>{clue.text}</p>}
                          {clue.comment && (
                            <small className="clue-comment">{clue.comment}</small>
                          )}
                          {clue.page && (
                            <span className="clue-page">p.{clue.page}</span>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </section>
  );
}
