import type { Attachment, Paper } from "../../shared/models";

type FileRow = {
  paper: Pick<Paper, "status" | "primary"> & {
    attachments: Pick<Attachment, "key" | "state" | "status">[];
  };
  attachment?: Pick<Attachment, "status">;
};

export function toolbarFileAction(rows: FileRow[]) {
  if (
    rows.some(
      ({ paper, attachment }) => (attachment ?? paper).status === "available",
    )
  )
    return "copy";
  const row = rows[0];
  if (
    rows.length === 1 &&
    !row.attachment &&
    row.paper.attachments.some(
      (file) =>
        file.key !== row.paper.primary &&
        file.state !== "excluded" &&
        file.status === "available",
    )
  )
    return "inspect";
  return "verify";
}
