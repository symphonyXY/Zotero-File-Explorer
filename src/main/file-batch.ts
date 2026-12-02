import fs from "node:fs/promises";
import path from "node:path";
import { setImmediate } from "node:timers/promises";
import { fileStatus } from "./paths";
import { identity, type Paper } from "../shared/models";
import { fileRef, type FileIssue, type FileRef } from "../shared/file-batch";

export interface VerifiedBatch {
  paths: string[];
  issues: FileIssue[];
}

type CheckedPath =
  { path: string } | { reason: "missing" | "not_downloaded" | "permission" };
async function check(raw: string): Promise<CheckedPath> {
  if (!raw || !path.isAbsolute(raw) || raw.includes("\0"))
    return { reason: "not_downloaded" };
  try {
    const real = await fs.realpath(raw);
    const { status } = await fileStatus(real);
    if (status === "available") return { path: real };
    return { reason: status === "permission" ? "permission" : "missing" };
  } catch (e: any) {
    return {
      reason:
        e.code === "EACCES" || e.code === "EPERM" ? "permission" : "missing",
    };
  }
}

export async function verifyFileBatch(
  refs: FileRef[],
  papers: ReadonlyMap<string, Paper>,
  isCurrent: () => boolean,
): Promise<VerifiedBatch> {
  if (!Array.isArray(refs)) throw Error("invalid_selection");
  const paths: string[] = [],
    issues: FileIssue[] = [];
  const checked = new Map<string, Promise<CheckedPath>>(),
    seen = new Set<string>();
  // Bound concurrent filesystem opens and preserve the original selection order.
  for (let start = 0; start < refs.length; start += 32) {
    // Cached/shared paths may resolve entirely as microtasks. Let index updates
    // reach the worker even while verifying a very large duplicate selection.
    if (start && start % 1024 === 0) await setImmediate();
    if (!isCurrent()) throw Error("selection_changed");
    const batch = await Promise.all(
      refs.slice(start, start + 32).map(async (raw) => {
        if (
          !raw ||
          typeof raw.instance !== "string" ||
          typeof raw.library !== "string" ||
          typeof raw.key !== "string" ||
          (raw.attachment !== undefined && typeof raw.attachment !== "string")
        )
          throw Error("invalid_selection");
        const owner = papers.get(identity(raw));
        const ref = fileRef({ ...raw, primary: owner?.primary });
        const attachment = owner?.attachments.find(
          (a) => a.key === ref.attachment && a.state !== "excluded",
        );
        const item = {
          ref,
          title: owner?.title || ref.key,
          filename: attachment?.filename || ref.attachment || "",
        };
        if (!attachment)
          return {
            item,
            result: {
              reason:
                owner && !ref.attachment ? "no_original" : "selection_changed",
            } as const,
          };
        if (!checked.has(attachment.path))
          checked.set(attachment.path, check(attachment.path));
        return { item, result: await checked.get(attachment.path)! };
      }),
    );
    for (const { item, result } of batch) {
      if ("reason" in result) {
        issues.push({ ...item, reason: result.reason });
        continue;
      }
      const id =
        process.platform === "win32" ? result.path.toLowerCase() : result.path;
      if (seen.has(id)) issues.push({ ...item, reason: "duplicate" });
      else {
        seen.add(id);
        paths.push(result.path);
      }
    }
  }
  if (!isCurrent()) throw Error("selection_changed");
  return { paths, issues };
}
