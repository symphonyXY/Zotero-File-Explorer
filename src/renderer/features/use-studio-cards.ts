// 工作室多卡会话管理：未保存防丢草稿、Zotero 10 直连保存与移入回收站、失败草稿恢复与快捷键控制。
import { useCallback, useLayoutEffect, useRef, useState } from "react";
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
  canSyncZotero?: boolean;
  zoteroReason?: string;
}

export interface StudioSession {
  ws: Workspace;
  tabs: StudioTab[];
  active: string;
  setActive: (id: string) => void;
  setTabs: React.Dispatch<React.SetStateAction<StudioTab[]>>;
  back: () => void;
  update: (paper: Paper, draft: Draft) => void;
  flushDraft: (paper: Paper) => Promise<void>;
}

export function useStudioCards(
  { ws, tabs, active, setActive, setTabs, back, update, flushDraft }: StudioSession,
  tab: StudioTab | undefined,
  editable: boolean,
  onReload: () => void,
) {
  const [saving, setSaving] = useState(false);
  const editableCard = useRef("");
  const latestTab = useRef(tab);
  latestTab.current = tab;
  const latestTabs = useRef(tabs);
  latestTabs.current = tabs;

  const patchTab = useCallback(
    (id: string, patch: Partial<StudioTab>) =>
      setTabs((all) =>
        all.map((v) => (identity(v.paper) === id ? { ...v, ...patch } : v)),
      ),
    [setTabs],
  );

  const canSave = editable && !saving;
  const canDelete = !!(
    !saving &&
    tab?.draft &&
    !tab.draft.creating &&
    tab.paper.library === "user:0" &&
    tab.paper.instance === ws.meta.instance &&
    !tab.paper.instance.startsWith("legacy:")
  );

  useLayoutEffect(() => {
    editableCard.current = editable ? active : "";
  }, [editable, active]);

  const copyMarkdown = useCallback(
    (draft: Draft) => {
      void window.zfe
        .call("text-copy", draft.text)
        .then(() => ws.notify({ kind: "success", message: "card_copied" }))
        .catch(ws.fail);
    },
    [ws],
  );

  const choose = useCallback(
    async (key: string) => {
      const current = latestTab.current;
      if (!current) return;
      setSaving(true);
      try {
        const draft = await window.zfe.call<Draft>("card-read", {
          target: current.paper,
          key,
        });
        update(current.paper, draft);
        patchTab(identity(current.paper), {
          candidates: [],
          saveError: undefined,
        });
      } catch (e) {
        ws.fail(e);
      } finally {
        setSaving(false);
      }
    },
    [patchTab, update, ws],
  );

  const changeText = useCallback(
    (value: string) => {
      const current = latestTab.current;
      if (current?.draft) update(current.paper, { ...current.draft, text: value });
    },
    [update],
  );

  /** 将当前 Zotero 速览卡 MD 文件移入 Zotero 回收站，并关闭标签页。 */
  const deleteCard = useCallback(async () => {
    const current = latestTab.current;
    if (!current?.draft || current.draft.creating || saving) return;
    const id = identity(current.paper);
    setSaving(true);
    patchTab(id, { saveError: undefined });
    try {
      await window.zfe.call("card-delete", {
        target: current.paper,
        key: current.draft.attachment,
      });
      const remaining = latestTabs.current.filter(
        (v) => identity(v.paper) !== id,
      );
      setTabs((all) => all.filter((v) => identity(v.paper) !== id));
      if (remaining.length === 0) {
        setActive("");
        back();
      } else if (active === id) {
        setActive(identity(remaining[0].paper));
      }
      ws.notify({ kind: "success", message: "card_deleted" });
      onReload();
    } catch (e: any) {
      patchTab(id, { saveError: e.message });
    } finally {
      setSaving(false);
    }
  }, [active, back, onReload, patchTab, saving, setActive, setTabs, ws]);

  /** 同步写入 Zotero 10 个人库附件（遵循严苛作用域，仅在可见可编辑工作室生效）。 */
  const save = useCallback(async () => {
    const current = latestTab.current;
    if (
      !current?.draft ||
      !canSave ||
      document.hidden ||
      document.getElementById("root")?.inert
    )
      return;
    setSaving(true);
    patchTab(active, { saveError: undefined });
    try {
      try {
        await flushDraft(current.paper);
      } catch {
        return;
      }
      const fresh = latestTab.current;
      if (
        !fresh?.draft ||
        editableCard.current !== active ||
        document.hidden ||
        document.getElementById("root")?.inert
      )
        return;
      const saved = await window.zfe.call<Draft>("card-save", {
        target: fresh.paper,
        draft: fresh.draft,
      });
      patchTab(active, {
        draft: saved,
        localStatus: undefined,
        restored: false,
        saveError: undefined,
        conflict: undefined,
      });
      ws.notify({ kind: "success", message: "card_saved" });
      ws.refresh();
    } catch (e: any) {
      patchTab(active, { saveError: e.message });
      if (e.message === "card_conflict" && latestTab.current?.draft) {
        try {
          patchTab(active, {
            conflict: await window.zfe.call("card-read", {
              target: latestTab.current.paper,
              key: latestTab.current.draft.attachment,
            }),
          });
        } catch (error) {
          ws.fail(error);
        }
      } else if (e.message === "card_multiple" && latestTab.current) {
        try {
          const reopened = await window.zfe.call<any>("card-open", {
            target: latestTab.current.paper,
            reload: true,
          });
          if (reopened.candidates?.length > 1) {
            patchTab(active, {
              draft: null,
              candidates: reopened.candidates,
              saveError: undefined,
            });
          }
        } catch (error) {
          ws.fail(error);
        }
      }
    } finally {
      setSaving(false);
    }
  }, [active, canSave, flushDraft, patchTab, ws]);

  const reload = useCallback(async () => {
    const current = latestTab.current;
    if (!current) return;
    setSaving(true);
    try {
      // 放弃草稿时若上一次本地写盘失败，忽略 flush 异常，确保用户始终能恢复干净版本。
      await flushDraft(current.paper).catch(() => {});
      const session = await window.zfe.call("card-open", {
        target: current.paper,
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
  }, [active, flushDraft, onReload, patchTab, ws]);

  const saveRef = useRef(save);
  saveRef.current = save;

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
        void saveRef.current();
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [canSave]);

  const retryDraft = useCallback(() => {
    const current = latestTab.current;
    if (current) void flushDraft(current.paper).catch(() => {});
  }, [flushDraft]);

  const closeTab = useCallback(
    async (paper: Paper) => {
      const id = identity(paper);
      try {
        await flushDraft(paper);
        const remaining = latestTabs.current.filter(
          (v) => identity(v.paper) !== id,
        );
        setTabs((all) => all.filter((v) => identity(v.paper) !== id));
        if (remaining.length === 0) {
          setActive("");
          back();
        } else if (active === id) {
          setActive(identity(remaining[0].paper));
        }
        void window.zfe.call("card-close", { target: paper }).catch(ws.fail);
      } catch {
        setActive(id);
      }
    },
    [active, back, flushDraft, setActive, setTabs, ws.fail],
  );

  const acceptCurrentBase = useCallback(() => {
    const current = latestTab.current;
    if (!current?.draft || !current.conflict) return;
    update(current.paper, {
      ...current.draft,
      baseMd5: current.conflict.baseMd5,
      confirmedKeys: current.conflict.confirmedKeys,
      creating: false,
    });
    patchTab(active, { conflict: undefined, saveError: undefined });
  }, [active, patchTab, update]);

  return {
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
  };
}
