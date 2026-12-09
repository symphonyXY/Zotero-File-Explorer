// 非侵入式操作回执条：平时完全隐退，发生同步/复制/异常时清晰呈现并支持重试或关闭。
import { Check, LoaderCircle, AlertCircle, X } from "lucide-react";
import type { Feedback } from "../../shared/models";
import type { CopyReceipt } from "../features/use-file-actions";
import { Button, IconButton } from "./controls";
import { CopyReport } from "./copy-report";

export function OperationStatus({
  feedback,
  receipt,
  retryCopy,
  retry,
  dismiss,
  t,
}: {
  feedback: Feedback;
  receipt: CopyReceipt | null;
  retryCopy: () => Promise<void>;
  retry: () => void;
  dismiss?: () => void;
  t: (k: string, v?: any) => string;
}) {
  if (receipt)
    return (
      <CopyReport
        receipt={receipt}
        retryCopy={retryCopy}
        dismiss={dismiss}
        t={t}
      />
    );
  const idle = feedback.kind === "idle";
  const text = (() => {
    if (idle) return "";
    const detail = feedback.detail;
    const rendered = t(
      feedback.message,
      detail ? { count: detail, detail } : undefined,
    );
    if (detail && !rendered.includes(detail)) return `${rendered} · ${detail}`;
    return rendered;
  })();
  return (
    <div
      className={`operation-status ${feedback.kind}`}
      role={feedback.kind === "error" ? "alert" : "status"}
      aria-live={feedback.kind === "error" ? "assertive" : "polite"}
    >
      {feedback.kind === "busy" && (
        <LoaderCircle className="spinner" size={14} />
      )}
      {feedback.kind === "success" && <Check size={14} />}
      {feedback.kind === "error" && <AlertCircle size={14} />}
      <span>{text}</span>
      {feedback.kind === "error" && feedback.retry && (
        <Button onClick={retry}>{t("retry_operation")}</Button>
      )}
      {feedback.kind === "error" && !feedback.retry && dismiss && (
        <IconButton label={t("dismiss")} onClick={dismiss}>
          <X size={13} />
        </IconButton>
      )}
    </div>
  );
}
