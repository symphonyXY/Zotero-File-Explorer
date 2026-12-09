// 文件复制与系统打开动作管理：稳定回调引用、批次回执与取消关闭能力。
import { useCallback, useRef, useState } from "react";
import {
  fileRef,
  type FileRef,
  type CopyReceipt,
} from "../../shared/file-batch";
import type { Feedback } from "../../shared/models";

export type { CopyReceipt };

export function useFileActions(
  notify: (feedback: Feedback) => void,
  fail: (error: unknown, retry?: Feedback["retry"]) => void,
) {
  const lastBatch = useRef<FileRef[]>([]);
  const latest = useRef(0);
  const [receipt, setReceipt] = useState<CopyReceipt | null>(null);

  const clearReceipt = useCallback(() => setReceipt(null), []);

  const copySelection = useCallback(
    async (resolve: () => Promise<FileRef[]> | FileRef[]) => {
      const request = ++latest.current;
      let batch: FileRef[] | undefined;
      try {
        batch = await resolve();
        if (request !== latest.current || !batch.length) return;
        lastBatch.current = batch;
        setReceipt(null);
        notify({ kind: "busy", message: "copy_checking" });
        const result = await window.zfe.call<CopyReceipt>("file-action", {
          action: "copy",
          refs: batch,
        });
        if (request !== latest.current) return;
        if (result.issues.length) {
          setReceipt(result);
          notify({ kind: "idle", message: "" });
        } else {
          notify({
            kind: "success",
            message: "copied",
            detail: String(result.count),
          });
        }
      } catch (error) {
        if (request === latest.current)
          fail(error, batch?.length ? "copy" : undefined);
      }
    },
    [notify, fail],
  );

  const files = useCallback(
    async (action: string, sources: (FileRef & { primary?: string })[]) => {
      const refs = sources.map(fileRef);
      if (action === "copy") return copySelection(() => refs);
      try {
        await window.zfe.call("file-action", { action, refs });
        if (action === "paths" || action === "names") {
          notify({ kind: "success", message: "copied_text" });
        }
      } catch (error) {
        fail(error);
      }
    },
    [copySelection, notify, fail],
  );

  const retryCopy = useCallback(
    () => copySelection(() => lastBatch.current),
    [copySelection],
  );

  return {
    files,
    receipt,
    clearReceipt,
    copySelection,
    retryCopy,
  };
}
