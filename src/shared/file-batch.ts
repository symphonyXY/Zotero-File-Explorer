import type { Identity } from "./models";

export interface FileRef extends Identity {
  attachment?: string;
}

// Freeze the chosen attachment when a paper row starts an operation.
export function fileRef(row: FileRef & { primary?: string }): FileRef {
  const { instance, library, key } = row;
  return { instance, library, key, attachment: row.attachment ?? row.primary };
}

export interface FileIssue {
  ref: FileRef;
  title: string;
  filename: string;
  reason:
    | "missing"
    | "not_downloaded"
    | "permission"
    | "duplicate"
    | "no_original"
    | "selection_changed";
}

export interface CopyReceipt {
  count: number;
  issues: FileIssue[];
}
