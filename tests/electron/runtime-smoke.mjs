// 检验 Windows 原生托盘和窗口使用的图标与仓库素材一致。
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

export async function verifyNativeIcons(app, root, checks) {
  const iconCheck = await app.evaluate(({ app, nativeImage, Tray }) => {
    const root = app.isPackaged
      ? process.resourcesPath
      : app.getAppPath() + "/assets/icons";
    for (const name of ["app.ico", "app.png"]) {
      const file = root + "/" + name;
      const image = nativeImage.createFromPath(file);
      if (image.isEmpty()) throw Error("Empty native icon: " + name);
      if (name === "app.png" && image.getSize().width !== 512)
        throw Error("Invalid main PNG dimensions");
    }
    // 与生产窗口和托盘相同，直接把多帧彩色 ICO 路径交给 Windows。
    const probe = new Tray(root + "/app.ico");
    try {
      if (probe.isDestroyed())
        throw Error("Color app icon tray creation failed");
    } finally {
      probe.destroy();
    }
    return { root };
  });
  for (const name of ["app.ico", "app.png"])
    assert.equal(
      createHash("sha256")
        .update(await fs.readFile(path.join(iconCheck.root, name)))
        .digest("hex"),
      createHash("sha256")
        .update(await fs.readFile(path.join(root, "assets/icons", name)))
        .digest("hex"),
    );
  checks.push(
    "approved app icon hashes, native icon loading and native Tray creation with the taskbar color ICO",
  );
}
