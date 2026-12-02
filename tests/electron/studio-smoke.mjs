// 检查工作室草稿恢复、编辑、模板持久化与阅读预览。
import assert from "node:assert/strict";
import path from "node:path";

export async function verifyStudio(page, qa, checks) {
  const target = {
    instance: "synthetic-instance",
    library: "user:0",
    key: "P0000000",
  };
  await page.evaluate(async (target) => {
    const draft = {
      attachment: "CARD0001",
      baseMd5: "",
      text: "# 自动恢复草稿\n\n保留多卡工作台内容。",
      creating: false,
      confirmedKeys: [],
    };
    await window.zfe.call("draft", { target, draft });
  }, target);
  await page
    .getByRole("textbox", { name: "搜索文献", exact: true })
    .fill('"Attention Is All You Need"');
  await page.waitForTimeout(250);
  await page.locator(".paper-row").first().click();
  // 通过卡片筛选定位固定身份，再从实际按钮进入工作室。
  await page.getByRole("button", { name: "已有速览卡", exact: true }).click();
  await page.waitForTimeout(250);
  await page.locator(".paper-row").first().click();
  await page
    .locator(".main-actions")
    .getByRole("button", { name: "速览卡片", exact: true })
    .click();
  await page.locator(".blocks-editor").waitFor();
  assert.equal(await page.locator(".card-block").count(), 1);
  assert(
    (
      await page
        .getByRole("textbox", { name: "模块正文", exact: true })
        .inputValue()
    ).includes("保留多卡工作台内容"),
  );
  // Edit blocks, collapse and reorder, then verify the same draft in each mode.
  await page
    .getByRole("textbox", { name: "模块标题", exact: true })
    .fill("持久草稿");
  await page
    .getByRole("textbox", { name: "模块正文", exact: true })
    .fill("Smoke test body.");
  await page.getByRole("button", { name: "新增空白块", exact: true }).click();
  await page
    .getByRole("textbox", { name: "模块标题", exact: true })
    .nth(1)
    .fill("第二节");
  await page
    .getByRole("button", { name: "上移模块", exact: true })
    .nth(1)
    .click();
  assert.equal(
    await page
      .getByRole("textbox", { name: "模块标题", exact: true })
      .first()
      .inputValue(),
    "第二节",
  );
  await page.getByRole("button", { name: "全部折叠", exact: true }).click();
  assert.equal(
    await page.getByRole("textbox", { name: "模块正文", exact: true }).count(),
    0,
  );
  await page.getByRole("button", { name: "全部展开", exact: true }).click();
  await page
    .getByRole("button", { name: "删除模块", exact: true })
    .first()
    .click();
  await page
    .getByRole("button", { name: "插入常用模块", exact: true })
    .first()
    .click();
  await page
    .locator(".module-menu")
    .getByRole("button", { name: "研究问题", exact: true })
    .click();
  await page.locator(".card-block").nth(1).waitFor();
  assert.equal(await page.locator(".card-block").count(), 2);
  await page.getByRole("button", { name: "插入文献信息", exact: true }).click();
  // The Markdown-to-block projection runs in a React effect. Wait for the
  // inserted block rather than racing the next render after the click.
  await page.locator(".card-block").nth(2).waitFor();
  assert.equal(await page.locator(".card-block").count(), 3);
  await page.getByRole("button", { name: "分屏编辑", exact: true }).click();
  const editor = page.getByRole("textbox", {
    name: "Markdown 正文",
    exact: true,
  });
  const blockMarkdown = await editor.inputValue();
  assert(blockMarkdown.includes("# 持久草稿\n\nSmoke test body."));
  assert(blockMarkdown.includes("# 文献基础信息"));
  await page.getByRole("button", { name: "分块卡片", exact: true }).click();
  await page.getByRole("button", { name: "分屏编辑", exact: true }).click();
  assert.equal(await editor.inputValue(), blockMarkdown);
  const finalDraft =
    "---\ncard_type: explorer-paper-card\nschema_version: 1\n---\n\n# 持久草稿\n\nSmoke test body.\n\n<script>window.__unsafe=true</script>\n\n![remote](https://example.com/tracker.png)";
  await editor.fill(finalDraft);
  // Cursor insertion and the complete formatting toolbar stay keyboard-accessible.
  await editor.evaluate((area) =>
    area.setSelectionRange(area.value.length, area.value.length),
  );
  await page
    .locator(".markdown-toolbar")
    .getByRole("button", { name: "插入文献信息", exact: true })
    .click();
  assert((await editor.inputValue()).startsWith(finalDraft));
  assert.equal(await page.locator(".markdown-toolbar .icon-btn").count(), 12);
  await editor.fill(finalDraft);
  await page.getByRole("button", { name: "模板", exact: true }).click();
  await page.getByRole("button", { name: "深度精读", exact: true }).click();
  await page.getByRole("button", { name: "应用模板", exact: true }).click();
  await page.locator(".template-confirm").waitFor();
  assert.equal(await editor.inputValue(), finalDraft);
  await page.getByRole("button", { name: "追加到末尾", exact: true }).click();
  assert((await editor.inputValue()).startsWith(finalDraft));
  assert.equal((await editor.inputValue()).match(/card_type:/g).length, 1);
  await editor.fill(finalDraft);
  await page.getByRole("button", { name: "模板", exact: true }).click();
  await page
    .getByRole("textbox", { name: "自定义模板名称", exact: true })
    .fill("Smoke custom");
  await page
    .getByRole("button", { name: "存为自定义模板", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Smoke custom", exact: true })
    .waitFor();
  // Existing notes remain protected even when they equal a saved template.
  await page.getByRole("button", { name: "应用模板", exact: true }).click();
  await page.locator(".template-confirm").waitFor();
  assert.equal(await editor.inputValue(), finalDraft);
  await page
    .locator(".template-confirm")
    .getByRole("button", { name: "取消", exact: true })
    .click();
  await page.getByRole("button", { name: "设为默认", exact: true }).click();
  await page.waitForFunction(async () =>
    (await window.zfe.call("boot")).settings.defaultCardTemplate.startsWith(
      "custom-",
    ),
  );
  await page.reload();
  await page.getByRole("treegrid").waitFor();
  const savedSettings = await page.evaluate(() => window.zfe.call("boot"));
  assert.equal(savedSettings.settings.customCardTemplates.length, 1);
  assert.equal(
    savedSettings.settings.defaultCardTemplate,
    savedSettings.settings.customCardTemplates[0].id,
  );
  await page
    .getByRole("textbox", { name: "搜索文献", exact: true })
    .fill('"Attention Is All You Need"');
  await page.getByRole("button", { name: "已有速览卡", exact: true }).click();
  await page.waitForTimeout(250);
  await page.locator(".paper-row").first().click();
  await page
    .locator(".main-actions")
    .getByRole("button", { name: "速览卡片", exact: true })
    .click();
  await page.locator(".blocks-editor").waitFor();
  await page.getByRole("button", { name: "模板", exact: true }).click();
  await page
    .getByRole("button", { name: "删除自定义模板", exact: true })
    .click();
  await page.waitForFunction(
    async () =>
      (await window.zfe.call("boot")).settings.defaultCardTemplate === "quick",
  );
  await page.getByRole("button", { name: "模板", exact: true }).click();
  await page.getByRole("button", { name: "分屏编辑", exact: true }).click();
  assert.equal(
    await page
      .getByRole("textbox", { name: "Markdown 正文", exact: true })
      .inputValue(),
    finalDraft,
  );
  await page.getByRole("button", { name: "纯净阅读", exact: true }).click();
  await page
    .locator(".preview-pane h1")
    .filter({ hasText: "持久草稿" })
    .waitFor();
  assert.equal(
    await page.locator(".preview-pane img, .preview-pane script").count(),
    0,
  );
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(qa, "studio.png") });
  checks.push(
    "block editing/reorder/collapse/delete, modules and metadata, exact mode roundtrip, split toolbar, template confirmation/append, custom template persistence/default/delete, safe reading",
  );
  await page.keyboard.press("Escape");
  const security = await page.evaluate(() => ({
    node: typeof window.require,
    bridge: typeof window.zfe.call,
    unsafe: window.__unsafe ?? false,
  }));
  assert.equal(security.node, "undefined");
  assert.equal(security.unsafe, false);
  checks.push("isolated preload and no Markdown script execution");
}
