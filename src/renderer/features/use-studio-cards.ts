// 工作室按论文身份读写卡片，先确认本地草稿落盘，再保存到 Zotero。
import { useLayoutEffect, useRef, useState } from "react";
import {
  identity,
  type Paper,
  type Draft,
  type RecordItem,
} from "../../shared/models";
import type { Workspace } from "./use-workspace";
import type { LocalStatus } from "./local-drafts";

export interface StudioTab {
  paper: Paper;
  draft: Draft | null;
  candidates: RecordItem[];
  restored: boolean;
  localStatus?: LocalStatus;
  conflict?: Draft;
  saveError?: string;
}

export interface StudioSession {
  ws: Workspace;
  active: string;
  setActive: (id: string) => void;
  setTabs: React.Dispatch<React.SetStateAction<StudioTab[]>>;
  update: (paper: Paper, draft: Draft) => void;
  flushDraft: (paper: Paper) => Promise<void>;
}

export function useStudioCards(
  { ws, active, setActive, setTabs, update, flushDraft }: StudioSession,
  tab: StudioTab | undefined,
  editable: boolean,
  onReload: () => void,
) {
  const [saving, setSaving] = useState(false);
  const editableCard = useRef("");
  const patchTab = (id: string, patch: Partial<StudioTab>) =>
    setTabs((all) =>
      all.map((v) => (identity(v.paper) === id ? { ...v, ...patch } : v)),
    );
  const canSave = editable && !saving;
  useLayoutEffect(() => {
    editableCard.current = editable ? active : "";
  }, [editable, active]);
  const copyMarkdown = (draft: Draft) => {
    void window.zfe
      .call("text-copy", draft.text)
      .then(() => ws.notify({ kind: "success", message: "card_copied" }))
      .catch(ws.fail);
  };
  const choose = async (key: string) => {
    if (!tab) return;
    setSaving(true);
    try {
      const draft = await window.zfe.call<Draft>("card-read", {
        target: tab.paper,
        key,
      });
      update(tab.paper, draft);
    } catch (e) {
      ws.fail(e);
    } finally {
      setSaving(false);
    }
  };
  const changeText = (value: string) => {
    if (tab?.draft) update(tab.paper, { ...tab.draft, text: value });
  };
  const save = async () => {
    if (
      !tab?.draft ||
      !canSave ||
      document.hidden ||
      document.getElementById("root")?.inert
    )
      return;
    setSaving(true);
    patchTab(active, { saveError: undefined });
    try {
      try {
        await flushDraft(tab.paper);
      } catch {
        // The local writer retains the text and exposes retry on this tab.
        return;
      }
      if (
        editableCard.current !== active ||
        document.hidden ||
        document.getElementById("root")?.inert
      )
        return;
      const saved = await window.zfe.call<Draft>("card-save", {
        target: tab.paper,
        draft: tab.draft,
      });
      patchTab(active, {
        draft: saved,
        localStatus: undefined,
        restored: false,
      });
      ws.notify({ kind: "success", message: "card_saved" });
      ws.refresh();
    } catch (e: any) {
      patchTab(active, { saveError: e.message });
      if (e.message === "card_conflict") {
        try {
          patchTab(active, {
            conflict: await window.zfe.call("card-read", {
              target: tab.paper,
              key: tab.draft.attachment,
            }),
          });
        } catch (error) {
          ws.fail(error);
        }
      }
    } finally {
      setSaving(false);
    }
  };
  const reload = async () => {
    if (!tab) return;
    setSaving(true);
    try {
      await flushDraft(tab.paper);
      const session = await window.zfe.call("card-open", {
        target: tab.paper,
        reload: true,
      });
      patchTab(active, {
        draft: session.draft,
        candidates: session.candidates,
        restored: false,
        localStatus: undefined,
        conflict: undefined,
        saveError: undefined,
      });
      onReload();
    } catch (e) {
      ws.fail(e);
    } finally {
      setSaving(false);
    }
  };
  useLayoutEffect(() => {
    if (!canSave) return;
    const key = (e: KeyboardEvent) => {
      if (
        !e.defaultPrevented &&
        !e.isComposing &&
        !e.altKey &&
        !e.shiftKey &&
        e.ctrlKey &&
        e.key.toLowerCase() === "s"
      ) {
        e.preventDefault();
        void save();
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });

  const retryDraft = () => {
    if (tab) void flushDraft(tab.paper).catch(() => {});
  };
  const closeTab = async (paper: Paper) => {
    const id = identity(paper);
    try {
      await flushDraft(paper);
      setTabs((all) => all.filter((v) => identity(v.paper) !== id));
      void window.zfe.call("card-close", { target: paper }).catch(ws.fail);
    } catch {
      setActive(id);
    }
  };
  const acceptCurrentBase = () => {
    if (!tab?.draft || !tab.conflict) return;
    update(tab.paper, {
      ...tab.draft,
      baseMd5: tab.conflict.baseMd5,
      confirmedKeys: tab.conflict.confirmedKeys,
      creating: false,
    });
    patchTab(active, { conflict: undefined, saveError: undefined });
  };
  return {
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
  };
}
