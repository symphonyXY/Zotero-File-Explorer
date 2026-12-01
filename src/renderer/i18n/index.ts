import { catalog } from "./catalog";
const extra: Record<string, [string, string]> = {
  card_blocks: ["分块卡片", "Block cards"],
  card_templates: ["模板", "Templates"],
  card_insert_module: ["插入常用模块", "Insert a section"],
  card_insert_metadata: ["插入文献信息", "Insert paper details"],
  card_tools_hint: [
    "按阅读思路，自由组织笔记",
    "Arrange notes around your reading",
  ],
  card_default: ["默认", "Default"],
  card_apply_template: ["应用模板", "Apply template"],
  card_set_default: ["设为默认", "Set as default"],
  card_template_confirm: [
    "当前内容将保留到你确认操作。选择替换正文或追加模板小节。",
    "Choose whether to replace the current notes or append the template sections.",
  ],
  card_replace: ["替换当前内容", "Replace current content"],
  card_append: ["追加到末尾", "Append to end"],
  card_template_name: ["自定义模板名称", "Custom template name"],
  card_save_template: ["存为自定义模板", "Save as custom template"],
  card_delete_template: ["删除自定义模板", "Delete custom template"],
  invalid_card_templates: [
    "模板最多 30 个，名称限 60 字，正文限 256 KiB，且须包含标准卡片标记。",
    "Use up to 30 templates, names up to 60 characters, and content up to 256 KiB with the standard card marker.",
  ],
  card_sections: ["{count} 个笔记模块", "{count} note sections"],
  card_expand_all: ["全部展开", "Expand all"],
  card_collapse_all: ["全部折叠", "Collapse all"],
  card_expand: ["展开模块", "Expand section"],
  card_collapse: ["折叠模块", "Collapse section"],
  card_move_up: ["上移模块", "Move section up"],
  card_move_down: ["下移模块", "Move section down"],
  card_delete_block: ["删除模块", "Delete section"],
  card_block_title: ["模块标题", "Section title"],
  card_block_body: ["模块正文", "Section body"],
  card_intro: ["导语 / 自由正文", "Introduction / free text"],
  card_new_section: ["自由笔记", "Free note"],
  card_add_block: ["新增空白块", "Add blank section"],
  format_heading2: ["二级标题", "Heading 2"],
  format_italic: ["斜体", "Italic"],
  format_code: ["行内代码", "Inline code"],
  format_quote: ["引用", "Blockquote"],
  format_codeblock: ["代码块", "Code block"],
  format_table: ["表格模板", "Table"],
  format_column: ["列", "Column"],
  card_studio_hint: [
    "分块梳理、分屏编辑与纯净阅读，草稿自动保存在本机。",
    "Block notes, split editing and focused reading. Drafts are saved locally.",
  ],
  mark_review: ["标记为待确认", "Mark as needs review"],
  invalid_draft: [
    "草稿过大或内容无效，请复制正文",
    "Draft is too large or invalid. Copy its contents.",
  ],
  unexpected_upload: [
    "Zotero 上传目标不安全，保存已停止",
    "Unsafe Zotero upload destination. Save stopped.",
  ],
  eyecare: ["夜间护眼 4.0", "Eye care 4.0"],
  ready: ["文献，随手可用", "Papers, within reach"],
  studio: ["速览卡工作室", "Paper Card studio"],
  back_library: ["返回文献列表", "Back to library"],
  close_tab: ["挂起草稿并关闭标签", "Keep draft and close tab"],
  connected: ["连接成功", "Connection successful"],
  connection_test: ["测试连接", "Test connection"],
  empty_title: ["让原始文献，随手可用", "Your original papers, within reach"],
  empty_hint: [
    "启动 Zotero 并开启本机通信，然后同步你的文献库。",
    "Start Zotero and allow local communication, then sync your library.",
  ],
  empty_search: ["没有匹配的文献", "No matching papers"],
  empty_search_hint: [
    "换个关键词，或清空筛选条件。",
    "Try another keyword or clear the filters.",
  ],
  index_hint: [
    "元数据保存在本机 · 原始附件始终留在 Zotero",
    "Metadata stays here · Originals stay in Zotero",
  ],
  no_selection: ["选择一篇文献", "Select a paper"],
  inspector_hint: [
    "标题、附件与速览卡会显示在这里。",
    "Details, attachments and Paper Cards appear here.",
  ],
  results_count: ["{count} 篇文献", "{count} papers"],
  selected_count: ["已选 {count} 项", "{count} selected"],
  glass_clear: ["超清透", "Ultraclear"],
  glass_standard_short: ["均衡标准", "Standard"],
  glass_solid: ["染色实底", "Fully tinted"],
  glass_hint: [
    "0% 为实底，100% 最通透，即时预览侧栏、顶栏和列表工具区；正文保持清晰。Windows 11 22H2 及以上支持桌面毛玻璃。保存同步快捷窗，取消恢复。",
    "0% is solid; 100% is clearest. Preview the sidebar, title bar and library toolbar. Text stays readable. Desktop acrylic requires Windows 11 22H2+. Save also applies to the quick window; Cancel restores the previous setting.",
  ],
  glass_system_disabled: [
    "系统已关闭透明效果或启用高对比度，当前使用实底。开启 Windows「辅助功能 → 视觉效果 → 透明效果」后可调节。",
    "System transparency is disabled or high contrast is enabled. Solid surfaces are used. Enable Windows Accessibility → Visual effects → Transparency effects to adjust.",
  ],
  appearance_hint: [
    "恰到好处的通透，适合长时间阅读。",
    "Just enough glass. Made for focused reading.",
  ],
  system_hint: [
    "只连接本机 Zotero；不会读取或改写 Zotero 数据库。",
    "Connects only to local Zotero. Never opens its database.",
  ],
  settings_saved: ["设置已保存", "Settings saved"],
  draft_protected: ["本地草稿保护", "Local draft protection"],
  card_authorization_notice: [
    "请在 Zotero 中允许保存速览卡",
    "Allow Paper Card access in Zotero",
  ],
  open_failed: [
    "文件未能打开，请检查默认应用",
    "Could not open the file. Check the default app.",
  ],
  clipboard_failed: ["文件复制失败，请重试", "File copy failed. Please retry."],
  clipboard_timeout: ["剪贴板繁忙，请重试", "Clipboard is busy. Please retry."],
  invalid_settings: [
    "设置格式有误，请检查后保存",
    "Check the settings before saving",
  ],
  invalid_api_url: [
    "仅允许本机 Zotero 的 /api/ 地址",
    "Only local Zotero /api/ URLs are allowed",
  ],
  worker_failed: [
    "后台服务已停止，请重新打开程序",
    "Background service stopped. Restart the app.",
  ],
  selection_changed: [
    "所选文献已变化，请重新选择",
    "Selection changed. Select the paper again.",
  ],
  rules_empty: [
    "内置识别始终开启。可添加自己的通配符规则。",
    "Built-in detection is always on. Add custom glob rules if needed.",
  ],
  builtin: ["内置识别", "Built-in detection"],
  move_up: ["上移规则", "Move rule up"],
  move_down: ["下移规则", "Move rule down"],
  filename_sample: ["例如 paper.dual.pdf", "e.g. paper.dual.pdf"],
  all_years: ["全部年份", "All years"],
  rule_result: ["实时判定", "Live classification"],
  card_choice: ["选择要编辑的速览卡", "Choose the Paper Card to edit"],
  no_preview: ["尚无可预览的速览卡", "No Paper Card preview yet"],
  card_merge_hint: [
    "Zotero 内容已变化。下面保留你的草稿；对照后重新保存。",
    "Zotero content changed. Your draft is kept below. Compare, then save again.",
  ],
  use_current_base: [
    "采用当前版本作为保存基准",
    "Use current version as save baseline",
  ],
  draft_flush_error: [
    "草稿未能写入磁盘，请复制正文后再退出",
    "Draft could not be saved. Copy it before quitting",
  ],
  collapse_sidebar: ["收起侧栏", "Collapse sidebar"],
  expand_sidebar: ["展开侧栏", "Expand sidebar"],
  open_studio: ["打开工作室", "Open studio"],
  preview_label: ["速览卡预览", "Paper Card preview"],
  drag_hint: [
    "可拖出真实文件 · Ctrl+C 复制",
    "Drag real files · Ctrl+C to copy",
  ],
  all_columns: ["列与排序", "Columns & sorting"],
  sort_desc: ["降序", "Descending"],
  sort_asc: ["升序", "Ascending"],
  poll_hint: ["同步间隔（15–86400 秒）", "Sync interval (15–86400 seconds)"],
  unsupported_upload: [
    "Zotero 返回了不受支持的上传目标",
    "Zotero returned an unsupported upload target",
  ],
};
export const tr = (
  language: string,
  key: string,
  values: Record<string, string | number> = {},
) => {
  const code = key.split(":")[0],
    pair = extra[code] ?? catalog[code],
    text =
      pair?.[language === "en" ? 1 : 0] ??
      (language === "en"
        ? "Operation failed. Please retry."
        : "操作未完成，请重试。");
  return (
    text.replace(/\{(\w+)\}/g, (_, name) => String(values[name] ?? "")) +
    (key.includes(":") ? " · " + key.slice(code.length + 1) : "")
  );
};
