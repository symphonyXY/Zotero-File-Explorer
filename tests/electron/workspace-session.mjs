import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { build } from "esbuild";
import { _electron as electron } from "playwright-core";
import electronPath from "electron";

export async function seedSession(
  prefix,
  count,
  apiUrl = "http://127.0.0.1:1/api/",
) {
  const qa = path.resolve("out", "qa");
  await fs.mkdir(qa, { recursive: true });
  const data = await fs.mkdtemp(path.join(qa, prefix));
  await fs.writeFile(
    path.join(qa, path.basename(data) + ".session.json"),
    JSON.stringify({ directory: path.basename(data) }),
    { flag: "wx" },
  );
  console.log("Synthetic session:", data);
  const fixture = await build({
    entryPoints: ["tests/electron/fixtures.ts"],
    bundle: true,
    platform: "node",
    write: false,
    format: "esm",
  });
  const { seed } = await import(
    "data:text/javascript;base64," +
      Buffer.from(fixture.outputFiles[0].contents).toString("base64")
  );
  return { data, ...(await seed(data, count, apiUrl)) };
}

export async function launchSession(data, application = ".") {
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  delete env.ZFE_DEV_URL;
  const app = await electron.launch({
    executablePath: electronPath,
    args: [application, "--smoke", "--data-dir=" + data],
    env,
    timeout: 30000,
  });
  try {
    await app.firstWindow();
    const deadline = Date.now() + 30000;
    while (Date.now() < deadline) {
      const page = app
        .windows()
        .find(
          (w) => w.url().startsWith("file:") && !w.url().endsWith("#quick"),
        );
      if (page) {
        await page.emulateMedia({ reducedMotion: "reduce" });
        await page.getByRole("treegrid").waitFor();
        return { app, page };
      }
      await delay(25);
    }
    assert.fail("Workspace failed to load");
  } catch (error) {
    await app.close();
    throw error;
  }
}
