// 批量复制回执详情：展示实际复制件数、逐项遗漏原因、原地重定位与一键重拷原批次。
import { useEffect, useState } from "react";
import { AlertCircle, Check, X } from "lucide-react";
import type { FileIssue } from "../../shared/file-batch";
import type { CopyReceipt } from "../features/use-file-actions";
import { Button, IconButton } from "./controls";

export function CopyReport({
  receipt,
  retryCopy,
  dismiss,
  t,
}: {
  receipt: CopyReceipt;
  retryCopy: () => Promise<void>;
  dismiss?: () => void;
  t: (k: string, v?: any) => string;
}) {
  const [expanded, setExpanded] = useState(false);
  const [page, setPage] = useState(0);
  const [retrying, setRetrying] = useState(false);
  const [relocated, setRelocated] = useState<string>("");

  useEffect(() => {
    setPage(0);
    setRelocated("");
  }, [receipt]);

  const omitted = receipt.issues.filter((i) => i.reason !== "duplicate");
  const duplicates = receipt.issues.length - omitted.length;
  const pageSize = 20;
  const totalPages = Math.max(1, Math.ceil(receipt.issues.length / pageSize));
  const shown = receipt.issues.slice(page * pageSize, (page + 1) * pageSize);

  const summary = [
    t("copy_delivered", { count: receipt.count }),
    omitted.length ? t("copy_omitted", { count: omitted.length }) : "",
    duplicates ? t("copy_duplicates", { count: duplicates }) : "",
    receipt.count === 0 ? t("copy_unchanged") : "",
  ]
    .filter(Boolean)
    .join(" · ");

  const relocate = async (issue: FileIssue) => {
    const chosen = await window.zfe.call<string>("pick-file");
    if (!chosen) return;
    await window.zfe.call("override", {
      paper: issue.ref,
      target: {
        instance: issue.ref.instance,
        library: issue.ref.library,
        key: issue.ref.attachment,
      },
      values: { path: chosen },
    });
    setRelocated(issue.filename || issue.title);
  };

  return (
    <div className="copy-report">
      <div
        className={`operation-status ${receipt.count ? "partial" : "error"}`}
        role={receipt.count ? "status" : "alert"}
      >
        {receipt.count ? <Check size={14} /> : <AlertCircle size={14} />}
        <span>{summary}</span>
        <Button onClick={() => setExpanded(!expanded)}>
          {t(expanded ? "copy_hide_details" : "copy_details")}
        </Button>
        <Button
          busy={retrying}
          onClick={() => {
            setRetrying(true);
            void retryCopy().finally(() => setRetrying(false));
          }}
        >
          {t("copy_retry_batch")}
        </Button>
        {dismiss && (
          <IconButton label={t("dismiss")} onClick={dismiss}>
            <X size={13} />
          </IconButton>
        )}
      </div>
      {expanded && (
        <div className="copy-details">
          {relocated && (
            <div className="copy-report-actions">
              <span role="status">
                {t("copy_relocated", { filename: relocated })}
              </span>
            </div>
          )}
          <ul>
            {shown.map((issue, idx) => (
              <li key={`${issue.ref.key}-${issue.ref.attachment}-${idx}`}>
                <div>
                  <strong>{issue.title}</strong>
                  <small className="copy-issue-meta">
                    <span>{issue.filename}</span>
                    <span className="copy-issue-reason">
                      {t("copy_reason_" + issue.reason)}
                    </span>
                  </small>
                </div>
                {["missing", "not_downloaded", "permission"].includes(
                  issue.reason,
                ) &&
                  issue.ref.attachment && (
                    <Button onClick={() => void relocate(issue)}>
                      {t("relocate")}
                    </Button>
                  )}
              </li>
            ))}
          </ul>
          {totalPages > 1 && (
            <div className="copy-report-actions">
              <Button disabled={page === 0} onClick={() => setPage(page - 1)}>
                {t("copy_previous")}
              </Button>
              <span>
                {page + 1} / {totalPages}
              </span>
              <Button
                disabled={page + 1 >= totalPages}
                onClick={() => setPage(page + 1)}
              >
                {t("copy_next")}
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
