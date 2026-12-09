import { afterEach, expect, it, vi } from "vitest";
import { identity, type Paper, type Attachment } from "../../src/shared/models";
import { refreshSelectedRows } from "../../src/renderer/features/selection-refresh";
import type { TableRow } from "../../src/renderer/features/table-selection";

const paper = (key: string, library = "user:0") =>
  ({
    instance: "fixture",
    library,
    key,
    primary: "OLD00001",
    status: "available",
    attachments: [],
  }) as unknown as Paper;
const row = (paper: Paper, attachment?: Attachment): TableRow => ({
  paper,
  attachment,
  paperIndex: 0,
  id: identity(paper) + (attachment ? "::" + attachment.key : ""),
});
afterEach(() => vi.unstubAllGlobals());

it("reconciles disappeared, retained and off-page selected identities after an index refresh", async () => {
  const kept = paper("P0000001"),
    removed = paper("P0000002"),
    offPage = paper("P0000002", "group:4");
  const selected = [kept, removed, offPage].map((p) => row(p));
  const call = vi
    .fn()
    .mockResolvedValue({
      token: 2,
      total: 2,
      rows: [{ ...offPage, primary: "NEW00001" }],
    });
  vi.stubGlobal("window", { zfe: { call } });
  const result = await refreshSelectedRows(
    new Map(selected.map((r) => [r.id, r])),
    [kept],
    2,
    2,
    () => true,
  );
  expect([...result.keys()]).toEqual([identity(kept), identity(offPage)]);
  expect(result.get(identity(offPage))?.paper.primary).toBe("NEW00001");
  expect(call.mock.calls.map(([command]) => command)).toEqual([
    "search-selection",
  ]);
});

it("validates an off-page selected child against its parent before keeping it", async () => {
  const owner = paper("P0000003");
  const child = { key: "CHILD001", state: "original" } as Attachment;
  const selected = row(owner, child);
  const call = vi
    .fn()
    .mockResolvedValueOnce({ token: 3, total: 2, rows: [owner] })
    .mockResolvedValueOnce({
      token: 3,
      rows: [{ ...owner, attachments: [{ ...child, state: "excluded" }] }],
    });
  vi.stubGlobal("window", { zfe: { call } });
  const result = await refreshSelectedRows(
    new Map([[selected.id, selected]]),
    [paper("P0000001")],
    2,
    3,
    () => true,
  );
  expect(result.size).toBe(0);
  expect(call).toHaveBeenLastCalledWith("search", {
    token: 3,
    offset: 1,
    limit: 1,
  });
});
