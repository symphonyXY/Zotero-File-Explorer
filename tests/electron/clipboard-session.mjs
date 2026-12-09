import assert from "node:assert/strict";
import path from "node:path";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createInterface } from "node:readline";

export async function clipboardSession(data) {
  const probe = spawn(
    "powershell.exe",
    [
      "-NoLogo",
      "-NoProfile",
      "-NonInteractive",
      "-STA",
      "-ExecutionPolicy",
      "Bypass",
      "-File",
      path.resolve("tests/electron/clipboard-probe.ps1"),
      data,
    ],
    { windowsHide: true, stdio: ["pipe", "pipe", "inherit"] },
  );
  const lines = createInterface({ input: probe.stdout })[
    Symbol.asyncIterator
  ]();
  const exited = once(probe, "exit");
  assert.equal((await lines.next()).value, "ready");
  return {
    async expectFiles(paths) {
      probe.stdin.write("read\n");
      const actual = JSON.parse((await lines.next()).value);
      assert.equal(actual.effect, 1, "Preferred DropEffect must be Copy");
      assert.deepEqual(
        actual.paths.sort(),
        [...paths].sort(),
        "Windows CF_HDROP contents",
      );
    },
    async restore() {
      probe.stdin.end("restore\n");
      assert.equal((await exited)[0], 0, "Clipboard probe failed");
    },
  };
}
