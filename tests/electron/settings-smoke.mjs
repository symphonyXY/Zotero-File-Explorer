// 在合成桌面会话中检查通透度、系统回退、主题与语言预览。
import assert from "node:assert/strict";
import path from "node:path";

export async function verifyTransparency(app, page, boot, checks) {
  await page.bringToFront();
  const sendSystem = async (system) =>
    app.evaluate(({ BrowserWindow }, data) => {
      for (const win of BrowserWindow.getAllWindows())
        win.webContents.send("zfe:event", { type: "system", data });
    }, system);
  // 可复现的界面内材质检查，不修改 Windows 的用户偏好。
  await sendSystem({ ...boot.system, transparent: true });
  const settingsButton = () =>
    page.getByRole("button", { name: "设置", exact: true }).first();
  const setTransparency = async (value) => {
    await settingsButton().click();
    const slider = page.getByRole("slider", {
      name: "界面通透度",
      exact: true,
    });
    await slider.focus();
    await slider.press(value === 0 ? "Home" : "End");
    assert.equal(Number(await slider.inputValue()), value);
    await page.getByRole("button", { name: "保存", exact: true }).click();
    await page.getByRole("dialog").waitFor({ state: "detached" });
    assert.equal(
      (await page.evaluate(() => window.zfe.call("boot"))).settings.glass,
      100 - value,
    );
  };
  // The title bar has a fixed screen region. Capturing that region avoids
  // locator scroll/stability waits on occluded Windows compositor surfaces,
  // while retaining the same real pixel comparison for both glass endpoints.
  const sidebarShot = async () => {
    const clip = await page.locator(".sidebar").boundingBox();
    assert(clip, "Sidebar bounds unavailable");
    return page.screenshot({ clip, animations: "disabled" });
  };
  await setTransparency(0);
  const solidShot = await sidebarShot();
  const solidColor = await page
    .locator(".sidebar")
    .evaluate((node) => getComputedStyle(node).backgroundColor);
  await setTransparency(100);
  const clearShot = await sidebarShot();
  const clearColor = await page
    .locator(".sidebar")
    .evaluate((node) => getComputedStyle(node).backgroundColor);
  assert.notEqual(clearColor, solidColor);
  const visual = await page.evaluate(
    async ([solid, clear]) => {
      const decode = async (data) => {
        const bitmap = await createImageBitmap(
          new Blob([new Uint8Array(data)], { type: "image/png" }),
        );
        const canvas = document.createElement("canvas");
        canvas.width = bitmap.width;
        canvas.height = bitmap.height;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(bitmap, 0, 0);
        bitmap.close();
        return ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      };
      const a = await decode(solid),
        b = await decode(clear);
      if (a.length !== b.length) throw Error("Screenshot dimensions changed");
      let difference = 0,
        changed = 0;
      for (let i = 0; i < a.length; i += 4) {
        const delta =
          (Math.abs(a[i] - b[i]) +
            Math.abs(a[i + 1] - b[i + 1]) +
            Math.abs(a[i + 2] - b[i + 2])) /
          3;
        difference += delta;
        if (delta > 6) changed++;
      }
      return {
        meanRgbDifference: difference / (a.length / 4),
        changedPixelRatio: changed / (a.length / 4),
      };
    },
    [[...solidShot], [...clearShot]],
  );
  assert(
    visual.meanRgbDifference > 3 && visual.changedPixelRatio > 0.2,
    JSON.stringify(visual),
  );
  checks.push({
    transparencyVisualDifference: visual,
    solidColor,
    clearColor,
    nativeDesktopMaterial: boot.system.material,
  });
  await page.evaluate(() => window.zfe.call("quick"));
  const previewQuick = app.windows().find((p) => p.url().endsWith("#quick"));
  assert(previewQuick);
  await previewQuick.waitForFunction(() =>
    ["0.32", "0.34"].includes(
      document.documentElement.style.getPropertyValue("--glass-alpha"),
    ),
  );
  await previewQuick.keyboard.press("Escape");
  await page.bringToFront();
  await sendSystem({ ...boot.system, transparent: true });
  await settingsButton().click();
  const tint = page.getByRole("slider", { name: "界面通透度", exact: true });
  await tint.focus();
  await tint.press("Home");
  await page.keyboard.press("Escape");
  await page.waitForFunction(() =>
    ["0.32", "0.34"].includes(
      document.documentElement.style.getPropertyValue("--glass-alpha"),
    ),
  );
  assert.equal(
    (await page.evaluate(() => window.zfe.call("boot"))).settings.glass,
    0,
  );
  await settingsButton().click();
  await sendSystem({ ...boot.system, transparent: false, material: false });
  await page.getByText("系统已关闭透明效果", { exact: false }).waitFor();
  assert.equal(
    await page
      .locator(".sidebar")
      .evaluate((node) => getComputedStyle(node).backdropFilter),
    "none",
  );
  assert.equal(
    await page
      .locator(".ambient")
      .evaluate((node) => getComputedStyle(node).display),
    "none",
  );
  await page.keyboard.press("Escape");
  await page.evaluate(
    (settings) => window.zfe.call("settings", settings),
    boot.settings,
  );
  await sendSystem(boot.system);
  checks.push(
    "transparency 0/100 visible pixels, saved values, quick window propagation, cancel rollback and system solid fallback",
  );
}

export async function verifySettingsPreview(page, qa, checks) {
  await page.getByRole("button", { name: "设置", exact: true }).first().click();
  await page.getByRole("dialog", { name: "设置", exact: true }).waitFor();
  await page
    .locator(".settings-zone")
    .getByRole("button", { name: "English", exact: true })
    .click();
  await page
    .locator(".settings-zone")
    .getByRole("radio", { name: "Dark", exact: true })
    .click();
  await page.getByRole("radio", { name: /Indigo|靛青/ }).click();
  await page.waitForFunction(
    () => document.documentElement.dataset.palette === "indigo",
  );
  await page.screenshot({ path: path.join(qa, "settings-dark.png") });
  await page.keyboard.press("Escape");
  await page.waitForFunction(
    () =>
      document.documentElement.lang === "zh-CN" &&
      document.documentElement.dataset.palette === "blue",
  );
  checks.push("settings live preview, language, theme cards, palette, Escape rollback");
}
