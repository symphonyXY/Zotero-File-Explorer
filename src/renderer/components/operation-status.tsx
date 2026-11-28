import { AlertCircle, Check, LoaderCircle } from "lucide-react";
import type { Feedback } from "../../shared/models";
import { Button } from "./controls";

// 普通底部状态栏保留操作回执与错误重试，不占用窗口拖动区域。
export function OperationStatus({
  feedback,
  t,
  retry,
}: {
  feedback: Feedback;
  t: (key: string, values?: any) => string;
  retry: () => void;
}) {
  return (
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
          {feedback.kind === "error" && (
            <Button onClick={retry}>{t("retry_operation")}</Button>
          )}
        </>
      )}
    </div>
  );
}
