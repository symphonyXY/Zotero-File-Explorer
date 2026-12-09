// 多卡记忆工作台：内置打开原文、导出 Markdown、移入回收站与 Zotero 10 直连保存，去除冗余装饰眉标。
import { useEffect, useState } from "react";
import {
  ArrowLeft,
  X,
  Copy,
  Save,
  NotebookPen,
  RotateCcw,
  ExternalLink,
  Download,
  Trash2,
} from "lucide-react";
import { identity } from "../../shared/models";
import {
  Button,
  IconButton,
  Segmented,
  useDebounced,
} from "../components/controls";
import { StudioEditor } from "./studio-editor";
import {
  useStudioCards,
  type StudioSession,
  type StudioTab,
} from "./use-studio-cards";
export type { StudioTab } from "./use-studio-cards";

export function Studio(
  props: StudioSession & {
    visible: boolean;
  },
) {
  const { ws, tabs, active, visible, setActive, back } = props;
  const { t } = ws;
  const tab = tabs.find((v) => identity(v.paper) === active);
  const [mode, setMode] = useState("blocks");
  const [moduleOpen, setModuleOpen] = useState(false);
  const [templateOpen, setTemplateOpen] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [ratio, setRatio] = useState(50);
  const text = useDebounced(tab?.draft?.text ?? "", 100);

  useEffect(() => {
    setConfirmDiscard(false);
    setConfirmDelete(false);
    setModuleOpen(false);
    setTemplateOpen(false);
  }, [active, mode]);

  // 严格遵循安全约束：仅在可见且可编辑工作室（非纯净阅读）下允许 Ctrl+S 推送 Zotero 10。
  const editable = !!(
    visible &&
    tab?.draft &&
    mode !== "read" &&
    !confirmDiscard &&
    !confirmDelete &&
    !templateOpen &&
    !moduleOpen &&
    !tab.conflict &&
    tab.paper.library === "user:0" &&
    tab.paper.instance === ws.meta.instance &&
    !tab.paper.instance.startsWith("legacy:")
  );

  const {
    saving,
    canSave,
    canDelete,
    copyMarkdown,
    choose,
    changeText,
    deleteCard,
    save,
    reload,
    retryDraft,
    closeTab,
    acceptCurrentBase,
  } = useStudioCards(props, tab, editable, () => {
    setConfirmDiscard(false);
    setConfirmDelete(false);
  });

  useEffect(() => {
    if (tab || !visible) return;
    if (tabs.length) setActive(identity(tabs[0].paper));
    else back();
  }, [tab, tabs, visible, back, setActive]);

  if (!tab) return null;

  const exportCard = () => {
    void window.zfe
      .call<{ count: number }>("card-export", { target: tab.paper })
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
    <section className="studio">
      <div className="workbench-tabs">
        <button type="button" className="back-btn" onClick={back}>
          <ArrowLeft size={15} />
          {t("back_library")}
        </button>
        {tabs.map((v) => (
          <div
            key={identity(v.paper)}
            className={`workbench-tab ${identity(v.paper) === active ? "active" : ""}`}
          >
            <button
              type="button"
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
              type="button"
              aria-label={t("close_tab")}
              disabled={saving}
              onClick={() => void closeTab(v.paper)}
            >
              <X size={13} />
            </button>
          </div>
        ))}
      </div>

      <div className="studio-header">
        <div className="studio-paper-meta">
          <h2>{tab.paper.title}</h2>
          {[tab.paper.authors, tab.paper.venue, tab.paper.year].some(Boolean) && (
            <p>
              {[tab.paper.authors, tab.paper.venue, tab.paper.year]
                .filter(Boolean)
                .join(" · ")}
            </p>
          )}
        </div>
        <div className="studio-actions">
          <Button
            disabled={!tab.paper.primary}
            onClick={() => void ws.files("open", [tab.paper])}
          >
            <ExternalLink size={14} />
            {t("card_original")}
          </Button>
          <IconButton
            label={t("card_export_one")}
            disabled={!tab.draft}
            onClick={exportCard}
          >
            <Download size={15} />
          </IconButton>
          <IconButton
            label={t("card_discard")}
            disabled={saving}
            onClick={() => {
              setConfirmDelete(false);
              setConfirmDiscard(!confirmDiscard);
            }}
          >
            <RotateCcw size={15} />
          </IconButton>
          {tab.draft && !tab.draft.creating && (
            <IconButton
              className="danger"
              label={t("card_delete_md")}
              disabled={!canDelete}
              onClick={() => {
                setConfirmDiscard(false);
                setConfirmDelete(!confirmDelete);
              }}
            >
              <Trash2 size={15} />
            </IconButton>
          )}
          <IconButton
            label={t("card_copy_markdown")}
            disabled={!tab.draft}
            onClick={() => tab.draft && copyMarkdown(tab.draft)}
          >
            <Copy size={15} />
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

      {confirmDelete && (
        <div className="conflict-panel danger-panel">
          <p>{t("card_confirm_delete")}</p>
          <div className="inline-actions">
            <Button onClick={() => setConfirmDelete(false)}>
              {t("cancel")}
            </Button>
            <Button
              className="danger"
              busy={saving}
              onClick={() => void deleteCard()}
            >
              {t("card_move_trash")}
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
                    : "card_zotero_linked",
              )}
            </span>
          </div>

          {tab.localStatus === "failed" && (
            <div className="conflict-panel">
              <p>{t("card_draft_error")}</p>
              <div className="inline-actions">
                <Button onClick={retryDraft}>{t("draft_retry")}</Button>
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

          <StudioEditor
            ws={ws}
            tab={tab}
            mode={mode}
            saving={saving}
            changeText={changeText}
            flushDraft={() => {
              if (tab.localStatus === "pending")
                void props.flushDraft(tab.paper).catch(() => {});
            }}
            acceptCurrentBase={acceptCurrentBase}
            text={text}
            ratio={ratio}
            setRatio={setRatio}
            moduleOpen={moduleOpen}
            setModuleOpen={setModuleOpen}
            templateOpen={templateOpen}
            setTemplateOpen={setTemplateOpen}
          />
        </>
      )}
    </section>
  );
}
