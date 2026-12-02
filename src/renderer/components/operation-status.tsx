import { AlertCircle, Check, LoaderCircle } from "lucide-react";
import type { Feedback } from "../../shared/models";
import { Button } from "./controls";
import type { CopyReceipt } from "../../shared/file-batch";
import { CopyReport } from "./copy-report";

// 普通底部状态栏保留操作回执与错误重试，不占用窗口拖动区域。
export function OperationStatus({
  feedback,
  t,
  retry,
  receipt,
  retryCopy,
}: {
  feedback: Feedback;
  t: (key: string, values?: any) => string;
  retry: () => void;
  receipt?: CopyReceipt;
  retryCopy: () => Promise<void>;
}) {
  return (
    <>
      {receipt && <CopyReport receipt={receipt} t={t} retry={retryCopy} />}
      {(!receipt || feedback.kind !== "idle") && (
        <div
          className={`operation-status ${feedback.kind}`}
          role="status"
          aria-live="polite"
          aria-atomic="true"
        >
          {feedback.kind !== "idle" && (
            <>
              {feedback.kind === "busy" ? (
                <LoaderCircle size={14} className="spinner" />
              ) : feedback.kind === "error" ? (
                <AlertCircle size={14} />
              ) : (
                <Check size={14} />
              )}
              <span>{t(feedback.message, { count: feedback.detail })}</span>
              {feedback.kind === "error" && feedback.retry && (
                <Button onClick={retry}>{t("retry_operation")}</Button>
              )}
            </>
          )}
        </div>
      )}
    </>
  );
}
