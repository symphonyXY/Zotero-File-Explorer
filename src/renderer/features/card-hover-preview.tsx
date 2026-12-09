// 速览卡悬停预览浮窗：鼠标移到「已创建 / 本机已建卡」徽章时即时浮现完整速览卡内容，支持移入滚动阅读。
import { useEffect, useState } from "react";
import { Maximize2, NotebookPen, Star } from "lucide-react";
import { identity, type Paper, type ReadingStatus } from "../../shared/models";
import { extractCardMeta, parseCardBlocks } from "../../shared/cards";
import type { Workspace } from "./use-workspace";
import { IconButton } from "../components/controls";
import { Markdown } from "../components/markdown";

interface CardPeekData {
  draftText: string | null;
  zoteroText: string | null;
  localCardText?: string | null;
  multipleCards: boolean;
}

export interface CardHoverAnchor {
  paper: Paper;
  rect: { top: number; left: number; right: number; bottom: number; width: number; height: number };
}

const POPOVER_WIDTH = 420;
const POPOVER_MAX_HEIGHT = 400;
const EDGE_GAP = 12;
const TOP_SAFE = 54;

/** 计算浮窗固定定位坐标：优先停靠徽章左侧，避免遮挡右侧速览栏或溢出视窗边界。 */
function computePosition(rect: CardHoverAnchor["rect"]) {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const width = Math.min(POPOVER_WIDTH, Math.max(260, vw - EDGE_GAP * 2));
  const maxHeight = Math.min(POPOVER_MAX_HEIGHT, Math.max(220, vh - TOP_SAFE - EDGE_GAP));

  let left = rect.left - width - 10;
  let top = rect.top - 16;

  if (left < EDGE_GAP) {
    // 左侧空间不足时改为停靠徽章正下方或正上方
    left = Math.max(EDGE_GAP, Math.min(rect.right - width, vw - width - EDGE_GAP));
    const spaceBelow = vh - rect.bottom - EDGE_GAP - 8;
    const spaceAbove = rect.top - TOP_SAFE - 8;
    if (spaceBelow >= 220 || spaceBelow >= spaceAbove) {
      top = rect.bottom + 8;
    } else {
      top = Math.max(TOP_SAFE, rect.top - maxHeight - 8);
    }
  } else {
    top = Math.max(TOP_SAFE, Math.min(top, vh - maxHeight - EDGE_GAP));
  }

  return { left, top, width, maxHeight };
}

/** 判断 Markdown 是否包含除空标题以外的正文内容。 */
function hasReadableBody(markdown: string): boolean {
  if (!markdown.trim()) return false;
  return parseCardBlocks(markdown).blocks.some(
    (b) => b.body.trim().length > 0 || b.title.trim().length > 0,
  );
}

export function CardHoverPreview({
  anchor,
  ws,
  onEnter,
  onLeave,
  onOpenStudio,
  onQuickLook,
}: {
  anchor: CardHoverAnchor;
  ws: Workspace;
  onEnter: () => void;
  onLeave: () => void;
  onOpenStudio: (p: Paper) => void;
  onQuickLook: (p: Paper) => void;
}) {
  const { t } = ws;
  const { paper, rect } = anchor;
  const paperId = identity(paper);

  const [loading, setLoading] = useState(true);
  const [markdown, setMarkdown] = useState("");
  const [multipleCards, setMultipleCards] = useState(
    paper.cardState === "card_multiple",
  );
  const [meta, setMeta] = useState<{
    tldr: string;
    readingStatus: ReadingStatus;
    importance: number;
    keywords: string[];
  }>({
    tldr: paper.tldr ?? "",
    readingStatus: paper.readingStatus ?? "unread",
    importance: paper.importance ?? 0,
    keywords: paper.cardKeywords ?? [],
  });

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setMarkdown("");
    setMultipleCards(paper.cardState === "card_multiple");
    setMeta({
      tldr: paper.tldr ?? "",
      readingStatus: paper.readingStatus ?? "unread",
      importance: paper.importance ?? 0,
      keywords: paper.cardKeywords ?? [],
    });

    void window.zfe
      .call<CardPeekData>("card-peek", { target: paper })
      .then((res) => {
        if (!alive) return;
        const effective =
          res.draftText ?? res.zoteroText ?? res.localCardText ?? "";
        setMarkdown(effective);
        setMultipleCards(Boolean(res.multipleCards));
        if (effective) {
          setMeta(extractCardMeta(effective));
        }
        setLoading(false);
      })
      .catch(() => {
        if (alive) setLoading(false);
      });

    return () => {
      alive = false;
    };
  }, [paperId, paper.cardUpdatedAt, paper.cards.length]);

  const pos = computePosition(rect);
  const showBody = hasReadableBody(markdown);

  return (
    <div
      className="card-hover-popover"
      role="dialog"
      aria-label={t("preview_label")}
      style={{
        left: pos.left,
        top: pos.top,
        width: pos.width,
        maxHeight: pos.maxHeight,
      }}
      onMouseEnter={onEnter}
      onMouseLeave={onLeave}
      onClick={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.stopPropagation()}
    >
      <div className="card-hover-head">
        <div className="card-hover-title-wrap">
          <strong title={paper.title}>{paper.title}</strong>
          <div className="card-hover-badges">
            <span className="badge card-badge">
              <NotebookPen size={10} />
              {t(paper.cardState)}
            </span>
            {meta.readingStatus !== "unread" && (
              <span className={`status-pill ${meta.readingStatus} active`}>
                {t("card_status_" + meta.readingStatus)}
              </span>
            )}
            {meta.importance > 0 && (
              <span
                className="quicklook-stars"
                aria-label={`${t("card_importance")} ${meta.importance}`}
              >
                {Array.from({ length: meta.importance }, (_, i) => (
                  <Star key={i} size={11} fill="currentColor" />
                ))}
              </span>
            )}
          </div>
        </div>
        <div className="card-hover-actions">
          <IconButton
            label={t("card_quick_look")}
            onClick={() => onQuickLook(paper)}
          >
            <Maximize2 size={13} />
          </IconButton>
          <IconButton
            label={t("open_studio")}
            onClick={() => onOpenStudio(paper)}
          >
            <NotebookPen size={13} />
          </IconButton>
        </div>
      </div>

      <div className="card-hover-body">
        {meta.tldr.trim() && (
          <div className="card-hover-tldr">
            <span>{t("card_tldr_label")}</span>
            <p>{meta.tldr}</p>
          </div>
        )}

        {meta.keywords.length > 0 && (
          <div className="card-hover-keywords">
            {meta.keywords.map((kw) => (
              <span key={kw} className="recall-kw">
                {kw}
              </span>
            ))}
          </div>
        )}

        {loading && !meta.tldr.trim() && !showBody ? (
          <p className="card-hover-empty">{t("card_loading")}</p>
        ) : showBody ? (
          <div className="card-hover-markdown">
            <Markdown text={markdown} />
          </div>
        ) : multipleCards ? (
          <p className="card-hover-empty">{t("card_hover_multiple")}</p>
        ) : !meta.tldr.trim() ? (
          <p className="card-hover-empty">{t("card_hover_empty")}</p>
        ) : null}
      </div>
    </div>
  );
}
