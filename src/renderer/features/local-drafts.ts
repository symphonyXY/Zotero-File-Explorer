import { identity, type Draft, type Identity } from "../../shared/models";

export type LocalStatus = "pending" | "saved" | "failed";
interface PendingDraft {
  target: Identity;
  draft: Draft;
  revision: number;
  queuedAt: number;
  timer?: ReturnType<typeof setTimeout>;
  writing?: Promise<void>;
}

// One writer per paper. Acknowledgements only describe the revision actually written.
export class LocalDraftQueue {
  private pending = new Map<string, PendingDraft>();

  constructor(
    private write: (target: Identity, draft: Draft) => Promise<unknown>,
    private status: (id: string, status: LocalStatus) => void,
  ) {}

  edit(target: Identity, draft: Draft) {
    const id = identity(target);
    const now = Date.now();
    const entry = this.pending.get(id) ?? {
      target,
      draft,
      revision: 0,
      queuedAt: now,
    };
    clearTimeout(entry.timer);
    entry.draft = draft;
    entry.revision++;
    // 连续高频输入超过 600ms 时强制落盘一次，避免长时间不间断输入导致草稿迟迟未写盘。
    const wait = now - entry.queuedAt >= 600 ? 0 : 180;
    entry.timer = setTimeout(() => {
      // writeLatest records a failure on the originating card and retains its text.
      void this.flush(id).catch(() => {});
    }, wait);
    this.pending.set(id, entry);
    this.status(id, "pending");
  }

  async flush(id: string) {
    const entry = this.pending.get(id);
    if (!entry) return;
    clearTimeout(entry.timer);
    if (!entry.writing) {
      entry.writing = this.writeLatest(id, entry).finally(() => {
        entry.writing = undefined;
      });
    }
    await entry.writing;
  }

  private async writeLatest(id: string, entry: PendingDraft) {
    this.status(id, "pending");
    for (;;) {
      const { revision, target, draft } = entry;
      try {
        await this.write(target, draft);
      } catch (error) {
        if (revision !== entry.revision) continue;
        clearTimeout(entry.timer);
        this.status(id, "failed");
        throw error;
      }
      if (revision === entry.revision) {
        clearTimeout(entry.timer);
        this.pending.delete(id);
        this.status(id, "saved");
        return;
      }
    }
  }

  async flushAll() {
    const ids = [...this.pending.keys()];
    const results = await Promise.allSettled(ids.map((id) => this.flush(id)));
    return ids.filter((_, i) => results[i].status === "rejected");
  }
}
