// 从正式源图导出 Windows 图标；只裁去外层留白，不重绘图案，不依赖 Python。
import fs from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { spawn } from "node:child_process";
const root = path.resolve(import.meta.dirname, "..");
if (!process.versions.electron) {
  const electron = (await import("electron")).default;
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  const code = await new Promise((resolve, reject) => {
    const child = spawn(electron, [import.meta.filename], {
      cwd: root,
      env,
      stdio: "inherit",
      windowsHide: true,
    });
    child.on("error", reject);
    child.on("exit", resolve);
  });
  process.exit(code ?? 1);
} else {
  void (async () => {
    const { app, nativeImage } = await import("electron");
    await app.whenReady();
    try {
      const sourcePath = path.join(root, "assets/icons/app-source.png");
      const source = nativeImage.createFromPath(sourcePath);
      const { width, height } = source.getSize();
      if (width !== 1024 || height !== 1024)
        throw Error("Expected approved 1024px source");
      const pixels = source.toBitmap();
      let left = width,
        top = height,
        right = 0,
        bottom = 0;
      for (let y = 0; y < height; y++)
        for (let x = 0; x < width; x++) {
          if (pixels[(y * width + x) * 4 + 3] >= 16) {
            left = Math.min(left, x);
            top = Math.min(top, y);
            right = Math.max(right, x + 1);
            bottom = Math.max(bottom, y + 1);
          }
        }
      if (left >= right || top >= bottom) throw Error("Empty icon artwork");
      // Edge/Chrome 的本机 32px 图标填满画布；本图保留约 1% 防裁切边距。
      const size = Math.max(right - left, bottom - top) + 16;
      const crop = {
        x: Math.floor((left + right - size) / 2),
        y: Math.floor((top + bottom - size) / 2),
        width: size,
        height: size,
      };
      if (
        crop.x < 0 ||
        crop.y < 0 ||
        crop.x + size > width ||
        crop.y + size > height
      )
        throw Error("Invalid icon crop");
      const artwork = source.crop(crop);
      const frames = [16, 24, 32, 48, 64, 128, 256].map((size) => ({
        size,
        png: artwork
          .resize({ width: size, height: size, quality: "best" })
          .toPNG(),
      }));
      const header = Buffer.alloc(6 + frames.length * 16);
      header.writeUInt16LE(1, 2);
      header.writeUInt16LE(frames.length, 4);
      let offset = header.length;
      frames.forEach(({ size, png }, index) => {
        const at = 6 + index * 16;
        header[at] = size === 256 ? 0 : size;
        header[at + 1] = header[at];
        header.writeUInt16LE(1, at + 4);
        header.writeUInt16LE(32, at + 6);
        header.writeUInt32LE(png.length, at + 8);
        header.writeUInt32LE(offset, at + 12);
        offset += png.length;
      });
      await fs.writeFile(
        path.join(root, "assets/icons/app.ico"),
        Buffer.concat([header, ...frames.map((f) => f.png)]),
      );
      await fs.writeFile(
        path.join(root, "assets/icons/app.png"),
        artwork.resize({ width: 512, height: 512, quality: "best" }).toPNG(),
      );
      const report = {
        source: "assets/icons/app-source.png",
        sourceSha256: createHash("sha256")
          .update(await fs.readFile(sourcePath))
          .digest("hex"),
        crop,
        frames: frames.map((f) => f.size),
        png: 512,
      };
      console.log(JSON.stringify(report, null, 2));
      app.exit(0);
    } catch (error) {
      console.error(error);
      app.exit(1);
    }
  })();
}
