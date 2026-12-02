// 组织工作室标签、编辑模式与逐卡保存回执。
import { useEffect, useState } from "react";
import { ArrowLeft, X, Copy, Save, NotebookPen, RotateCcw } from "lucide-react";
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
    tabs: StudioTab[];
    visible: boolean;
    back: () => void;
  },
) {
  const { ws, tabs, active, visible, setActive, back } = props;
  const { t } = ws;
  const tab = tabs.find((v) => identity(v.paper) === active);
  const [mode, setMode] = useState("blocks");
  const [moduleOpen, setModuleOpen] = useState(false);
  const [templateOpen, setTemplateOpen] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [ratio, setRatio] = useState(50);
  const text = useDebounced(tab?.draft?.text ?? "", 100);
  useEffect(() => {
    setConfirmDiscard(false);
    setModuleOpen(false);
    setTemplateOpen(false);
  }, [active, mode]);
  const editable = !!(
    visible &&
    tab?.draft &&
    mode !== "read" &&
    !confirmDiscard &&
    !templateOpen &&
    !moduleOpen &&
    !tab.conflict &&
    tab.paper.library === "user:0" &&
    tab.paper.instance === ws.meta.instance
  );
  const {
    saving,
    canSave,
    copyMarkdown,
    choose,
    changeText,
    save,
    reload,
    retryDraft,
    closeTab,
    acceptCurrentBase,
  } = useStudioCards(props, tab, editable, () => setConfirmDiscard(false));
  useEffect(() => {
    if (tab || !visible) return;
    if (tabs.length) setActive(identity(tabs[0].paper));
    else back();
  }, [tab, tabs, visible, back, setActive]);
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
            <button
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
              aria-label={t("close_tab")}
              disabled={saving}
              onClick={() => void closeTab(v.paper)}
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
            onClick={() => tab.draft && copyMarkdown(tab.draft)}
          >
            <Copy size={16} />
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
                    : "draft_source",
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
