import { useRef, useState } from "react";
import {
  fileRef,
  type FileRef,
  type CopyReceipt,
} from "../../shared/file-batch";
import type { Feedback } from "../../shared/models";

export function useFileActions(
  notify: (feedback: Feedback) => void,
  fail: (error: unknown, retry?: Feedback["retry"]) => void,
) {
  const lastBatch = useRef<FileRef[]>([]);
  const latest = useRef(0);
  const [receipt, setReceipt] = useState<CopyReceipt>();
  const copySelection = async (
    resolve: () => Promise<FileRef[]> | FileRef[],
  ) => {
    const request = ++latest.current;
    let batch: FileRef[] | undefined;
    try {
      batch = await resolve();
      if (request !== latest.current || !batch.length) return;
      lastBatch.current = batch;
      setReceipt(undefined);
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
  };
  const files = async (
    action: string,
    sources: (FileRef & { primary?: string })[],
  ) => {
    const refs = sources.map(fileRef);
    if (action === "copy") return copySelection(() => refs);
    try {
      await window.zfe.call("file-action", { action, refs });
      notify({
        kind: "success",
        message:
          action === "paths" || action === "names"
            ? "copied_text"
            : "available",
      });
    } catch (error) {
      fail(error);
    }
  };
  return {
    files,
    receipt,
    copySelection,
    retryCopy: () => copySelection(() => lastBatch.current),
  };
}
