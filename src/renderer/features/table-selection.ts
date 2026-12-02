import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { identity, type Attachment, type Paper } from "../../shared/models";
import { fileRef, type FileRef } from "../../shared/file-batch";
import { SELECTION_PAGE_SIZE } from "../../shared/search";
import { refreshSelectedRows, selectionPage } from "./selection-refresh";
import type { Workspace } from "./use-workspace";

export interface TableRow {
  id: string;
  paper: Paper;
  attachment?: Attachment;
  paperIndex: number;
}
export function rowRef(row: TableRow) {
  const { instance, library, key, primary } = row.paper;
  return fileRef({
    instance,
    library,
    key,
    attachment: row.attachment?.key ?? primary,
  });
}

// An explicit selection keeps rows even when an attachment is collapsed. In
// select-all mode only the exceptions and the explicitly selected children live here.
interface Selection {
  rows: Map<string, TableRow>;
  all?: { token: number; total: number };
  omitted: Set<string>;
}
const empty = (): Selection => ({ rows: new Map(), omitted: new Set() });
const has = (state: Selection, row: TableRow) =>
  state.all && !row.attachment
    ? !state.omitted.has(row.id)
    : state.rows.has(row.id);
const order = (a: TableRow, b: TableRow) =>
  a.paperIndex - b.paperIndex ||
  a.paper.attachments.findIndex((f) => f.key === a.attachment?.key) -
    b.paper.attachments.findIndex((f) => f.key === b.attachment?.key);

export function useTableSelection(ws: Workspace) {
  const [state, render] = useState(empty);
  const live = useRef(state);
  const token = useRef(ws.token);
  const verifying = useRef<{
    original: Map<string, TableRow>;
    confirmed: Promise<Map<string, TableRow>>;
  }>(undefined);
  useLayoutEffect(() => {
    token.current = ws.token;
  }, [ws.token]);
  const set = (value: Selection) => {
    live.current = value;
    render(value);
  };
  useLayoutEffect(() => {
    set(empty());
  }, [ws.filters, ws.meta.instance]);
  useLayoutEffect(() => {
    verifying.current = undefined;
    if (live.current.all) {
      if (live.current.all.token !== ws.token) set(empty());
      return;
    }
    if (ws.token === undefined || !live.current.rows.size) return;
    const original = live.current.rows;
    let active = true;
    const confirmed = refreshSelectedRows(
      original,
      ws.rows,
      ws.total,
      ws.token,
      () => active,
    ).catch((error) => {
      if (active) ws.fail(error, "search");
      return new Map<string, TableRow>();
    });
    verifying.current = { original, confirmed };
    void confirmed.then((valid) => {
      if (!active || live.current.all) return;
      const next = new Map(live.current.rows);
      for (const [id, row] of original) {
        if (next.get(id) !== row) continue;
        const match = valid.get(id);
        if (match) next.set(id, match);
        else next.delete(id);
      }
      set({ ...live.current, rows: next });
      verifying.current = undefined;
    });
    return () => {
      active = false;
    };
  }, [ws.token]);

  const replace = (rows: TableRow[]) => {
    set({ rows: new Map(rows.map((r) => [r.id, r])), omitted: new Set() });
  };
  const toggle = (row: TableRow) => {
    const previous = live.current;
    const rows = new Map(previous.rows),
      omitted = new Set(previous.omitted);
    if (previous.all && !row.attachment) {
      if (omitted.has(row.id)) omitted.delete(row.id);
      else omitted.add(row.id);
    } else if (rows.has(row.id)) rows.delete(row.id);
    else rows.set(row.id, row);
    set({ ...previous, rows, omitted });
  };
  const selectAll = (flat: TableRow[]) => {
    if (ws.token === undefined) return;
    set({
      all: { token: ws.token, total: ws.total },
      omitted: new Set(),
      rows: new Map(flat.filter((r) => r.attachment).map((r) => [r.id, r])),
    });
  };
  const count = (state.all?.total ?? 0) - state.omitted.size + state.rows.size;
  const paperLookup = useMemo(
    () => new Map(ws.rows.map((p) => [identity(p), p])),
    [ws.rows],
  );
  const currentRow = (r: TableRow): TableRow => {
    const paper = paperLookup.get(identity(r.paper));
    if (!paper) return r;
    return {
      ...r,
      paper,
      attachment:
        paper.attachments.find((a) => a.key === r.attachment?.key) ??
        r.attachment,
    };
  };
  const loadedSelection = useMemo(() => {
    const rows = [...state.rows.values()].map(currentRow);
    if (state.all)
      ws.rows.forEach((paper, paperIndex) => {
        const id = identity(paper);
        if (!state.omitted.has(id)) rows.push({ id, paper, paperIndex });
      });
    return rows.sort(order);
  }, [state, ws.rows, paperLookup]);

  const refs = async (snapshot: Selection) => {
    const pending = verifying.current;
    const valid = await pending?.confirmed;
    const explicit = [...snapshot.rows.values()]
      .flatMap((r) => {
        if (valid && pending?.original.get(r.id) === r) {
          const confirmed = valid.get(r.id);
          return confirmed ? [confirmed] : [];
        }
        return [currentRow(r)];
      })
      .sort(order);
    if (!snapshot.all) return explicit.map(rowRef);
    const children = new Map<string, FileRef[]>();
    for (const r of explicit) {
      const id = identity(r.paper),
        files = children.get(id) ?? [];
      files.push(rowRef(r));
      children.set(id, files);
    }
    const { token: expected, total } = snapshot.all;
    const result: FileRef[] = [];
    for (let offset = 0; offset < total; offset += SELECTION_PAGE_SIZE) {
      if (token.current !== expected) throw Error("selection_changed");
      const page = await selectionPage(expected, total, offset);
      if (token.current !== expected) throw Error("selection_changed");
      for (const paper of page) {
        const id = identity(paper);
        if (!snapshot.omitted.has(id)) result.push(fileRef(paper));
        for (const file of children.get(id) ?? []) result.push(file);
      }
    }
    return result;
  };
  const act = async (action: string, row?: TableRow) => {
    if (ws.token === undefined) return;
    const snapshot = live.current;
    const resolve = async () => {
      const files =
        row && !has(snapshot, row) ? [rowRef(row)] : await refs(snapshot);
      if (token.current !== ws.token) throw Error("selection_changed");
      return files;
    };
    try {
      if (action === "copy") await ws.copySelection(resolve);
      else if (action === "drag") {
        const files = await resolve();
        if (files.length) window.zfe.drag(files);
      } else await ws.files(action, await resolve());
    } catch (error) {
      ws.fail(error);
    }
  };
  return {
    count,
    loadedSelection,
    has: (row: TableRow) => has(state, row),
    replace,
    toggle,
    selectAll,
    act,
  };
}
export type TableSelection = ReturnType<typeof useTableSelection>;
