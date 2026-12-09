import { build } from "esbuild";
import { Worker } from "node:worker_threads";

export async function startWorker(directory: string) {
  const bundle = await build({
    entryPoints: ["src/main/worker.ts"],
    bundle: true,
    platform: "node",
    write: false,
    format: "cjs",
  });
  const server = new Worker(bundle.outputFiles[0].text, {
    eval: true,
    workerData: { directory },
  });
  let sequence = 0;
  function call<T>(command: string, payload?: unknown): Promise<T> {
    const id = ++sequence;
    return new Promise((resolve, reject) => {
      const listener = (result: {
        id: number;
        ok: boolean;
        value: T;
        error: string;
      }) => {
        if (result.id !== id) return;
        server.off("message", listener);
        server.off("error", reject);
        if (result.ok) resolve(result.value);
        else reject(Error(result.error));
      };
      server.on("message", listener);
      server.once("error", reject);
      server.postMessage({ id, command, payload });
    });
  }
  return { call, terminate: () => server.terminate() };
}
