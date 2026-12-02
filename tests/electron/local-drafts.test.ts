import { describe, expect, it, vi } from "vitest";
import { identity, type Draft } from "../../src/shared/models";
import { LocalDraftQueue } from "../../src/renderer/features/local-drafts";

const a = { instance: "fixture", library: "user:0", key: "P0000001" };
const b = { ...a, key: "P0000002" };
const draft = (text: string): Draft => ({
  text,
  baseMd5: "",
  confirmedKeys: [],
  creating: true,
  attachment: "CARD0001",
});
function deferred() {
  let resolve!: () => void, reject!: (error: Error) => void;
  const promise = new Promise<void>((ok, fail) => {
    resolve = ok;
    reject = fail;
  });
  return { promise, resolve, reject };
}

describe("local draft acknowledgements", () => {
  it.each(["success", "failure"])(
    "ignores an older %s after a new edit",
    async (result) => {
      const first = deferred(),
        second = deferred();
      const write = vi
        .fn()
        .mockReturnValueOnce(first.promise)
        .mockReturnValueOnce(second.promise);
      const status = vi.fn();
      const queue = new LocalDraftQueue(write, status);
      queue.edit(a, draft("一"));
      const flush = queue.flush(identity(a));
      queue.edit(a, draft("一\n二"));
      if (result === "success") first.resolve();
      else first.reject(Error("old failure"));
      await Promise.resolve();
      expect(status).not.toHaveBeenCalledWith(identity(a), "saved");
      expect(status).not.toHaveBeenCalledWith(identity(a), "failed");
      expect(write).toHaveBeenLastCalledWith(a, draft("一\n二"));
      second.resolve();
      await flush;
      expect(status).toHaveBeenLastCalledWith(identity(a), "saved");
      await queue.flushAll();
      expect(write).toHaveBeenCalledTimes(2);
    },
  );

  it("waits for every in-flight card and retries exactly the failed card", async () => {
    const first = deferred();
    const write = vi
      .fn()
      .mockReturnValueOnce(first.promise)
      .mockResolvedValue(true);
    const status = vi.fn();
    const queue = new LocalDraftQueue(write, status);
    queue.edit(a, draft("首张：失败后仍保留\n"));
    queue.edit(b, draft("第二张"));
    const finished = vi.fn();
    const flush = queue.flushAll().then(finished);
    await Promise.resolve();
    expect(status).toHaveBeenCalledWith(identity(b), "saved");
    expect(finished).not.toHaveBeenCalled();
    first.reject(Error("disk full"));
    await flush;
    expect(finished).toHaveBeenCalledWith([identity(a)]);
    expect(status).toHaveBeenLastCalledWith(identity(a), "failed");
    await queue.flush(identity(a));
    expect(write).toHaveBeenLastCalledWith(a, draft("首张：失败后仍保留\n"));
    expect(write).toHaveBeenCalledTimes(3);
    expect(status).toHaveBeenLastCalledWith(identity(a), "saved");
  });
});
