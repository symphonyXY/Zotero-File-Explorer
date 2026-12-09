import { identity, type Identity, type Paper } from "../../shared/models";
import { SELECTION_PAGE_SIZE } from "../../shared/search";
import type { TableRow } from "./table-selection";

export interface CompactPaper extends Identity {
  primary: string;
  status: string;
}
export async function selectionPage(
  token: number,
  total: number,
  offset: number,
) {
  const page = await window.zfe.call<{
    token: number;
    total: number;
    rows: CompactPaper[];
  }>("search-selection", { token, offset, limit: SELECTION_PAGE_SIZE });
  if (
    page.token !== token ||
    page.total !== total ||
    page.rows.length !== Math.min(SELECTION_PAGE_SIZE, total - offset)
  )
    throw Error("selection_changed");
  return page.rows;
}

// Check the same selection against the newly filtered order. Only an off-page
// parent with a selected attachment needs its full Paper to validate that child.
export async function refreshSelectedRows(
  selected: Map<string, TableRow>,
  first: Paper[],
  total: number,
  token: number,
  current: () => boolean,
) {
  const byOwner = new Map<string, TableRow[]>();
  const confirmed = new Map<string, TableRow>();
  for (const row of selected.values()) {
    const owner = identity(row.paper),
      children = byOwner.get(owner) ?? [];
    children.push(row);
    byOwner.set(owner, children);
  }
  const confirm = (paper: Paper, paperIndex: number) => {
    const owner = identity(paper);
    for (const row of byOwner.get(owner) ?? []) {
      const attachment =
        row.attachment &&
        paper.attachments.find(
          (child) =>
            child.key === row.attachment?.key && child.state !== "excluded",
        );
      if (!row.attachment || attachment)
        confirmed.set(row.id, { id: row.id, paper, paperIndex, attachment });
    }
    byOwner.delete(owner);
  };
  first.forEach(confirm);
  for (
    let offset = first.length;
    byOwner.size && offset < total;
    offset += SELECTION_PAGE_SIZE
  ) {
    if (!current()) throw Error("selection_changed");
    const page = await selectionPage(token, total, offset);
    for (const [i, paper] of page.entries()) {
      const rows = byOwner.get(identity(paper));
      if (!rows) continue;
      const index = offset + i;
      if (rows.some((r) => r.attachment)) {
        if (!current()) throw Error("selection_changed");
        const full = await window.zfe.call<{ token: number; rows: Paper[] }>(
          "search",
          { token, offset: index, limit: 1 },
        );
        if (
          full.token !== token ||
          !full.rows[0] ||
          identity(full.rows[0]) !== identity(paper)
        )
          throw Error("selection_changed");
        confirm(full.rows[0], index);
      } else {
        confirm({ ...rows[0].paper, ...paper }, index);
      }
    }
  }
  return confirmed;
}
