import { useId, useMemo, useState } from "react";
import { Check, CircleAlert } from "lucide-react";
import type { CopyReceipt, FileIssue } from "../../shared/file-batch";
import { Button } from "./controls";

type Translate = (
  key: string,
  values?: Record<string, string | number>,
) => string;

export function CopyReport({
  receipt,
  retry,
  t,
}: {
  receipt: CopyReceipt;
  retry: () => Promise<void>;
  t: Translate;
}) {
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const panel = useId();
  const duplicates = useMemo(
    () => receipt.issues.filter((issue) => issue.reason === "duplicate").length,
    [receipt],
  );
  const omitted = receipt.issues.length - duplicates;
  const summary = [
    t("copy_delivered", { count: receipt.count }),
    omitted ? t("copy_omitted", { count: omitted }) : "",
    duplicates ? t("copy_duplicates", { count: duplicates }) : "",
    receipt.count ? "" : t("copy_unchanged"),
  ]
    .filter(Boolean)
    .join(" · ");
  const relocate = async (issue: FileIssue) => {
    const { instance, library, key, attachment } = issue.ref;
    if (!attachment) return;
    setBusy(true);
    setMessage("");
    try {
      const path = await window.zfe.call<string>("pick-file");
      if (!path) return;
      await window.zfe.call("override", {
        paper: { instance, library, key },
        target: { instance, library, key: attachment },
        values: { path },
      });
      setMessage(t("copy_relocated", { filename: issue.filename }));
    } catch (error) {
      setMessage(t(error instanceof Error ? error.message : "open_failed"));
    } finally {
      setBusy(false);
    }
  };
  const pageSize = 40;
  const pages = Math.ceil(receipt.issues.length / pageSize);
  return (
    <section className="copy-report">
      <div className={`operation-status ${omitted ? "partial" : "success"}`}>
        {omitted ? <CircleAlert size={14} /> : <Check size={14} />}
        <span role="status">{summary}</span>
        <Button
          aria-expanded={open}
          aria-controls={panel}
          onClick={() => setOpen(!open)}
        >
          {t(open ? "copy_hide_details" : "copy_details")}
        </Button>
      </div>
      {open && (
        <div
          id={panel}
          className="copy-details"
          role="region"
          aria-label={t("copy_details")}
        >
          <ul>
            {receipt.issues
              .slice(page * pageSize, (page + 1) * pageSize)
              .map((issue, i) => (
                <li key={page * pageSize + i}>
                  <div>
                    <strong>
                      {issue.filename || issue.ref.attachment || issue.ref.key}
                    </strong>
                    <small>{issue.title}</small>
                  </div>
                  <span>{t("copy_reason_" + issue.reason)}</span>
                  {issue.ref.attachment &&
                    ["missing", "not_downloaded", "permission"].includes(
                      issue.reason,
                    ) && (
                      <Button
                        disabled={busy}
                        onClick={() => void relocate(issue)}
                      >
                        {t("relocate")}
                      </Button>
                    )}
                </li>
              ))}
          </ul>
          <div className="copy-report-actions">
            {pages > 1 && (
              <>
                <Button disabled={!page} onClick={() => setPage(page - 1)}>
                  {t("copy_previous")}
                </Button>
                <span>
                  {page + 1} / {pages}
                </span>
                <Button
                  disabled={page + 1 >= pages}
                  onClick={() => setPage(page + 1)}
                >
                  {t("copy_next")}
                </Button>
              </>
            )}
            <span role="status">{message}</span>
            <Button disabled={busy} onClick={() => void retry()}>
              {t("copy_retry_batch")}
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}
