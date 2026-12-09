// 原生 NSIS 的 3 倍高分品牌位图：配合 ManifestDPIAware 与 HALFTONE 重采样，在 100%–250% DPI 均清晰锐利。
import fs from "node:fs/promises";
import path from "node:path";
import { spawn } from "node:child_process";
const root = path.resolve(import.meta.dirname, "..");
if (!process.versions.electron) {
  const { buildInstallerDialogs } = await import("./installer-dialogs.mjs");
  await buildInstallerDialogs();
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
  void render();
}

async function render() {
  const { app, BrowserWindow } = await import("electron");
  await app.whenReady();
  let window;
  try {
    const icon = (
      await fs.readFile(path.join(root, "assets/icons/app.png"))
    ).toString("base64");
    window = new BrowserWindow({
      show: false,
      webPreferences: {
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    });
    await window.loadURL(
      'data:text/html,<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data:"><canvas></canvas>',
    );
    const assets = await window.webContents.executeJavaScript(
      `(${draw.toString()})(${JSON.stringify(icon)})`,
    );
    for (const [name, asset] of Object.entries(assets)) {
      await fs.writeFile(
        path.join(root, "assets/installer", name + ".bmp"),
        bitmap(asset),
      );
    }
    console.log(
      "NSIS brand assets: sidebar 492×942, header 450×171 (3x 24-bit BMP)",
    );
    window.destroy();
    app.exit(0);
  } catch (error) {
    console.error(error);
    if (window && !window.isDestroyed()) window.destroy();
    app.exit(1);
  }
}

// 在离线沙箱 canvas 中排版；输出 RGBA 像素而非抓取桌面。
async function draw(icon) {
  const image = new Image();
  image.src = "data:image/png;base64," + icon;
  await image.decode();
  function create(width, height) {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    return [canvas, canvas.getContext("2d")];
  }
  function finish(canvas, context) {
    return {
      width: canvas.width,
      height: canvas.height,
      pixels: [...context.getImageData(0, 0, canvas.width, canvas.height).data],
    };
  }
  // 3 倍高分画布（基准 164×314 -> 492×942，150×57 -> 450×171），逻辑坐标保持原 2 倍排版比例并整体 1.5× 放大。
  const [sidebar, c] = create(492, 942);
  c.imageSmoothingEnabled = true;
  c.imageSmoothingQuality = "high";
  c.scale(1.5, 1.5);
  const gradient = c.createLinearGradient(0, 0, 328, 628);
  gradient.addColorStop(0, "#edf5ff");
  gradient.addColorStop(0.5, "#dcecff");
  gradient.addColorStop(1, "#c9ddfb");
  c.fillStyle = gradient;
  c.fillRect(0, 0, 328, 628);
  for (const [x, y, radius, color] of [
    [300, 20, 190, "#ffffff55"],
    [-50, 520, 240, "#ffffff38"],
  ]) {
    c.beginPath();
    c.arc(x, y, radius, 0, Math.PI * 2);
    c.fillStyle = color;
    c.fill();
  }
  c.fillStyle = "#265681";
  c.font = '600 19px "Segoe UI", sans-serif';
  c.fillText("ZOTERO", 34, 45);
  c.fillStyle = "#52718f";
  c.font = '16px "Segoe UI", sans-serif';
  c.fillText("FILE EXPLORER", 34, 69);
  c.drawImage(image, 78, 120, 172, 172);
  c.fillStyle = "#193d68";
  c.font = '600 30px "Segoe UI", sans-serif';
  c.fillText("Papers,", 34, 366);
  c.fillText("within reach.", 34, 407);
  c.fillStyle = "#739bc7";
  c.fillRect(34, 449, 48, 3);
  c.fillStyle = "#4e6c8e";
  c.font = '18px "Segoe UI", sans-serif';
  c.fillText("Find. Share. Read.", 34, 490);
  c.fillStyle = "#6682a3";
  c.font = '15px "Segoe UI", sans-serif';
  c.fillText("WINDOWS  /  OFFLINE", 34, 588);
  const [header, h] = create(450, 171);
  h.imageSmoothingEnabled = true;
  h.imageSmoothingQuality = "high";
  h.scale(1.5, 1.5);
  h.fillStyle = "#ffffff";
  h.fillRect(0, 0, 300, 114);
  const tint = h.createLinearGradient(0, 0, 300, 0);
  tint.addColorStop(0, "#ffffff");
  tint.addColorStop(1, "#f0f6ff");
  h.fillStyle = tint;
  h.fillRect(0, 0, 300, 114);
  h.drawImage(image, 206, 19, 76, 76);
  return { sidebar: finish(sidebar, c), header: finish(header, h) };
}

function bitmap({ width, height, pixels }) {
  const stride = (width * 3 + 3) & ~3;
  const output = Buffer.alloc(54 + stride * height);
  output.write("BM");
  output.writeUInt32LE(output.length, 2);
  output.writeUInt32LE(54, 10);
  output.writeUInt32LE(40, 14);
  output.writeInt32LE(width, 18);
  output.writeInt32LE(height, 22);
  output.writeUInt16LE(1, 26);
  output.writeUInt16LE(24, 28);
  output.writeUInt32LE(stride * height, 34);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const source = (y * width + x) * 4,
        target = 54 + (height - 1 - y) * stride + x * 3;
      output[target] = pixels[source + 2];
      output[target + 1] = pixels[source + 1];
      output[target + 2] = pixels[source];
    }
  return output;
}
