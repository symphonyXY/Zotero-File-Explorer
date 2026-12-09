// 置顶 3 秒记忆速览卡面板：直接关联 Zotero 中的 PaperCard.md，支持原地快编保存、移入回收站与离线 AI 提炼。
import { useEffect, useState } from "react";
import {
  BookOpen,
  ClipboardCopy,
  ClipboardPaste,
  Download,
  Maximize2,
  NotebookPen,
  Plus,
  RotateCcw,
  Save,
  Star,
  Trash2,
  X,
} from "lucide-react";
import {
  identity,
  type Paper,
  type ReadingStatus,
} from "../../shared/models";
import {
  buildAiRecallPrompt,
  extractCardMeta,
  parseAiRecallPaste,
} from "../../shared/cards";
import type { Workspace } from "./use-workspace";
import { Button, IconButton } from "../components/controls";
import { Markdown } from "../components/markdown";

interface CardPeekReply {
  draftText: string | null;
  zoteroText: string | null;
  localCardText?: string | null;
  hasLegacyLocal?: boolean;
  hasZoteroCard: boolean;
  zoteroCardKey: string;
  canSyncZotero: boolean;
  zoteroReason: string;
  multipleCards: boolean;
}

export function RecallCardPanel({
  paper,
  ws,
  onOpenStudio,
  onQuickLook,
}: {
  paper: Paper;
  ws: Workspace;
  onOpenStudio: (p: Paper) => void;
  onQuickLook?: (p: Paper) => void;
}) {
  const { t, settings } = ws;
  const english = settings.language === "en";
  const paperId = identity(paper);

  const [tldr, setTldr] = useState(paper.tldr ?? "");
  const [status, setStatus] = useState<ReadingStatus>(
    paper.readingStatus ?? "unread",
  );
  const [importance, setImportance] = useState(paper.importance ?? 0);
  const [keywords, setKeywords] = useState<string[]>(paper.cardKeywords ?? []);
  const [kwInput, setKwInput] = useState("");
  const [bodyText, setBodyText] = useState("");
  const [savedSnapshot, setSavedSnapshot] = useState({
    tldr: paper.tldr ?? "",
    readingStatus: (paper.readingStatus ?? "unread") as ReadingStatus,
    importance: paper.importance ?? 0,
    keywords: paper.cardKeywords ?? ([] as string[]),
  });
  const [hasZoteroCard, setHasZoteroCard] = useState(paper.cards.length > 0);
  const [hasLegacyLocal, setHasLegacyLocal] = useState(
    Boolean(paper.hasLocalCard && paper.cards.length === 0),
  );
  const [zoteroCardKey, setZoteroCardKey] = useState(
    paper.cards.length === 1 ? paper.cards[0].key : "",
  );
  const [canSyncZotero, setCanSyncZotero] = useState(false);
  const [multipleCards, setMultipleCards] = useState(paper.cards.length > 1);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteRaw, setPasteRaw] = useState("");

  useEffect(() => {
    let alive = true;
    const baseMeta = {
      tldr: paper.tldr ?? "",
      readingStatus: (paper.readingStatus ?? "unread") as ReadingStatus,
      importance: paper.importance ?? 0,
      keywords: paper.cardKeywords ?? ([] as string[]),
    };
    setTldr(baseMeta.tldr);
    setStatus(baseMeta.readingStatus);
    setImportance(baseMeta.importance);
    setKeywords(baseMeta.keywords);
    setSavedSnapshot(baseMeta);
    setDirty(false);
    setConfirmDelete(false);
    setPasteOpen(false);
    setPasteRaw("");

    void window.zfe
      .call<CardPeekReply>("card-peek", { target: paper })
      .then((res) => {
        if (!alive) return;
        const effective = res.draftText ?? res.zoteroText ?? res.localCardText ?? "";
        setBodyText(effective);
        setHasZoteroCard(res.hasZoteroCard);
        setHasLegacyLocal(Boolean(res.hasLegacyLocal && !res.hasZoteroCard));
        setZoteroCardKey(res.zoteroCardKey);
        setCanSyncZotero(res.canSyncZotero);
        setMultipleCards(res.multipleCards);
        if (effective) {
          const meta = extractCardMeta(effective);
          setTldr(meta.tldr);
          setStatus(meta.readingStatus);
          setImportance(meta.importance);
          setKeywords(meta.keywords);
          setSavedSnapshot({
            tldr: meta.tldr,
            readingStatus: meta.readingStatus,
            importance: meta.importance,
            keywords: meta.keywords,
          });
        } else {
          const empty = {
            tldr: "",
            readingStatus: "unread" as ReadingStatus,
            importance: 0,
            keywords: [] as string[],
          };
          setTldr(empty.tldr);
          setStatus(empty.readingStatus);
          setImportance(empty.importance);
          setKeywords(empty.keywords);
          setSavedSnapshot(empty);
        }
        setDirty(false);
      })
      .catch(() => {});

    return () => {
      alive = false;
    };
  }, [paperId, paper.cardUpdatedAt, paper.cards.length, ws.meta.lastSync]);

  /** 将当前修改直接保存写入 Zotero 10 中的 PaperCard.md。 */
  const saveToZotero = async (
    override?: {
      tldr?: string;
      readingStatus?: ReadingStatus;
      importance?: number;
      keywords?: string[];
    },
    overrideText?: string,
  ) => {
    setSaving(true);
    try {
      const metaPatch = {
        tldr: override?.tldr ?? tldr,
        readingStatus: override?.readingStatus ?? status,
        importance: override?.importance ?? importance,
        keywords: override?.keywords ?? keywords,
      };
      const res = await window.zfe.call<{ text: string; key: string }>(
        "card-quick-save",
        {
          target: paper,
          ...(overrideText !== undefined ? { text: overrideText } : {}),
          meta: metaPatch,
        },
      );
      const nextMeta = extractCardMeta(res.text);
      setBodyText(res.text);
      setTldr(nextMeta.tldr);
      setStatus(nextMeta.readingStatus);
      setImportance(nextMeta.importance);
      setKeywords(nextMeta.keywords);
      setSavedSnapshot({
        tldr: nextMeta.tldr,
        readingStatus: nextMeta.readingStatus,
        importance: nextMeta.importance,
        keywords: nextMeta.keywords,
      });
      setHasZoteroCard(true);
      setHasLegacyLocal(false);
      setZoteroCardKey(res.key);
      setDirty(false);
    } catch (err) {
      ws.fail(err);
    } finally {
      setSaving(false);
    }
  };

  const revertUnsaved = () => {
    setTldr(savedSnapshot.tldr);
    setStatus(savedSnapshot.readingStatus);
    setImportance(savedSnapshot.importance);
    setKeywords(savedSnapshot.keywords);
    setDirty(false);
  };

  const deleteFromZotero = async () => {
    if (!zoteroCardKey && !hasLegacyLocal) return;
    setSaving(true);
    try {
      await window.zfe.call("card-delete", {
        target: paper,
        ...(zoteroCardKey ? { key: zoteroCardKey } : {}),
      });
      const empty = {
        tldr: "",
        readingStatus: "unread" as ReadingStatus,
        importance: 0,
        keywords: [] as string[],
      };
      setBodyText("");
      setTldr("");
      setStatus("unread");
      setImportance(0);
      setKeywords([]);
      setSavedSnapshot(empty);
      setHasZoteroCard(false);
      setHasLegacyLocal(false);
      setZoteroCardKey("");
      setDirty(false);
      setConfirmDelete(false);
    } catch (err) {
      ws.fail(err);
    } finally {
      setSaving(false);
    }
  };

  const addKeyword = () => {
    const val = kwInput.trim();
    if (!val || keywords.includes(val) || keywords.length >= 12) {
      setKwInput("");
      return;
    }
    setKeywords([...keywords, val]);
    setKwInput("");
    setDirty(true);
  };

  const removeKeyword = (word: string) => {
    setKeywords(keywords.filter((k) => k !== word));
    setDirty(true);
  };

  const copyAiPrompt = () => {
    const prompt = buildAiRecallPrompt(paper, english);
    void window.zfe
      .call("text-copy", prompt)
      .then(() =>
        ws.notify({ kind: "success", message: "card_ai_prompt_copied" }),
      )
      .catch(ws.fail);
  };

  const applyAiPaste = () => {
    if (!pasteRaw.trim()) return;
    const { text, meta } = parseAiRecallPaste(pasteRaw);
    setPasteOpen(false);
    setPasteRaw("");
    void saveToZotero(meta, text).then(() =>
      ws.notify({ kind: "success", message: "card_paste_ai_applied" }),
    );
  };

  const exportMarkdown = () => {
    void window.zfe
      .call<{ count: number }>("card-export", { target: paper })
      .then((res) => {
        if (res.count > 0)
          ws.notify({
            kind: "success",
            message: "card_exported",
            detail: String(res.count),
          });
      })
      .catch(ws.fail);
  };

  return (
    <section className="recall-panel">
      <div className="recall-head">
        <div className="recall-head-title">
          <BookOpen size={15} />
          <h3>{t("preview_label")}</h3>
          {(dirty || hasZoteroCard || hasLegacyLocal) && (
            <span
              className={`recall-sync-badge ${dirty || hasLegacyLocal ? "unsaved" : "synced"}`}
            >
              {saving
                ? t("draft_pending")
                : dirty
                  ? t("card_unsaved_edits")
                  : hasLegacyLocal
                    ? t("card_local")
                    : t("card_zotero_linked")}
            </span>
          )}
        </div>
        <div className="recall-head-actions">
          {onQuickLook && (
            <IconButton
              label={t("card_quick_look")}
              onClick={() => onQuickLook(paper)}
            >
              <Maximize2 size={14} />
            </IconButton>
          )}
          {bodyText && (
            <IconButton label={t("card_export_one")} onClick={exportMarkdown}>
              <Download size={14} />
            </IconButton>
          )}
          {((hasZoteroCard && !multipleCards && canSyncZotero && zoteroCardKey) ||
            hasLegacyLocal) && (
            <IconButton
              className="danger"
              label={t("card_delete_md")}
              disabled={saving}
              onClick={() => setConfirmDelete((v) => !v)}
            >
              <Trash2 size={14} />
            </IconButton>
          )}
        </div>
      </div>

      {confirmDelete && (
        <div className="recall-delete-box">
          <p>{t("card_confirm_delete")}</p>
          <div className="inline-actions">
            <Button onClick={() => setConfirmDelete(false)}>
              {t("cancel")}
            </Button>
            <Button
              className="danger"
              busy={saving}
              onClick={() => void deleteFromZotero()}
            >
              {t("card_move_trash")}
            </Button>
          </div>
        </div>
      )}

      {/* 顶部 3 秒记忆锚点：一句话总结 + 阅读状态 + 重要度 + 记忆关键词 */}
      <div className="recall-anchor">
        <label className="recall-tldr-wrap">
          <span className="recall-field-label">{t("card_tldr_label")}</span>
          <textarea
            className="recall-tldr-input"
            rows={2}
            value={tldr}
            placeholder={t("card_tldr_placeholder")}
            onChange={(e) => {
              setTldr(e.target.value);
              setDirty(true);
            }}
          />
        </label>

        <div className="recall-meta-row">
          <div className="status-pills" role="group" aria-label={t("status")}>
            {(["unread", "skimmed", "deep"] as const).map((st) => (
              <button
                key={st}
                type="button"
                className={`status-pill ${st} ${status === st ? "active" : ""}`}
                aria-pressed={status === st}
                onClick={() => {
                  setStatus(st);
                  setDirty(true);
                }}
              >
                {t("card_status_" + st)}
              </button>
            ))}
          </div>

          <div
            className="importance-stars"
            role="group"
            aria-label={t("card_importance")}
          >
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                key={n}
                type="button"
                className={`imp-star ${n <= importance ? "lit" : ""}`}
                aria-label={`${t("card_importance")} ${n}`}
                onClick={() => {
                  setImportance(importance === n ? 0 : n);
                  setDirty(true);
                }}
              >
                <Star
                  size={13}
                  fill={n <= importance ? "currentColor" : "none"}
                />
              </button>
            ))}
          </div>
        </div>

        <div className="recall-keywords">
          {keywords.map((kw) => (
            <span key={kw} className="recall-kw">
              <button
                type="button"
                onClick={() => ws.setFilters((f) => ({ ...f, tag: kw }))}
              >
                {kw}
              </button>
              <button
                type="button"
                className="kw-remove"
                aria-label={t("close")}
                onClick={() => removeKeyword(kw)}
              >
                <X size={11} />
              </button>
            </span>
          ))}
          {keywords.length < 12 && (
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

        {(dirty || hasLegacyLocal) && (
          <div className="recall-save-row">
            <Button
              primary
              busy={saving}
              disabled={!canSyncZotero || multipleCards}
              onClick={() => void saveToZotero()}
            >
              <Save size={14} />
              {t("card_save")}
            </Button>
            {dirty && (
              <Button disabled={saving} onClick={revertUnsaved}>
                <RotateCcw size={13} />
                {t("card_discard")}
              </Button>
            )}
          </div>
        )}
      </div>

      {/* 卡片正文清晰速览（无正文时不占多余空框） */}
      {bodyText && (
        <div className="inline-preview">
          <Markdown text={bodyText} />
        </div>
      )}

      {/* 离线 AI 协作与深度工作台入口 */}
      {pasteOpen && (
        <div className="ai-paste-box">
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
            <Button
              primary
              busy={saving}
              disabled={!pasteRaw.trim() || !canSyncZotero}
              onClick={applyAiPaste}
            >
              {t("card_paste_ai_apply")}
            </Button>
            <Button onClick={() => setPasteOpen(false)}>{t("cancel")}</Button>
          </div>
        </div>
      )}

      <div className="recall-actions">
        <Button
          primary={!dirty}
          className="studio-open"
          onClick={() => onOpenStudio(paper)}
        >
          <NotebookPen size={15} />
          {t("open_studio")}
        </Button>
        <div className="recall-ai-row">
          <Button onClick={copyAiPrompt}>
            <ClipboardCopy size={14} />
            {t("card_copy_ai_prompt")}
          </Button>
          <Button onClick={() => setPasteOpen((v) => !v)}>
            <ClipboardPaste size={14} />
            {t("card_paste_ai")}
          </Button>
        </div>
      </div>
    </section>
  );
}
