# 更新日志

采用 SemVer（MAJOR.MINOR.PATCH），`package.json` 是唯一版本源。未发布变更先进入 Unreleased。

## Unreleased

## 1.0.0 — 2026-12-09

首个正式版本，采用 Electron / React / TypeScript，提供 Windows x64 完整离线安装包。

- **高效检索与原件交付**：通过本机回环只读 API 检索 Zotero 标题、作者、年份、DOI、标签、摘要与文件名，支持短语查询、文献库/多级分类、阅读状态与附件状态筛选；默认精简三列紧凑表格（支持 1:1 自由拖拽列宽），展开附件时原始附件始终置顶排在翻译与待确认文件上方；支持离线搜索、本地星标、Ctrl/Shift 跨页多选、原生 `CF_HDROP` 真实文件复制与 `startDrag` 拖出。
- **Zotero 直连速览记忆卡**：`PaperCard.md` 直接保存在 Zotero 10 个人库附件存储目录（单源存储，支持移入 Zotero 回收站）；提供右侧置顶速览快编面板、速览卡片徽章悬停预览浮窗、空格键 Quick Look 大卡、Zotero 摘要与 PDF 高亮批注线索提取、单篇/全库 Markdown 导出、100% 离线 AI 提炼提示词复制与粘贴回填；多卡工作室支持四套双语模板、自定义模板、分块卡片实时拖拽换序（FLIP 弹簧动效）、分屏 Markdown 编辑、纯净阅读与防丢草稿保护。
- **Apple OS 27 液态玻璃界面与快捷入口**：通边液态玻璃侧栏搭配高对比纯净实底正文画布，提供四款 Apple 系统强调色（经典蓝默认 / 靛青灵感 / 清透青碧 / 钛金石墨）、图案按键主题卡片、浅色/深色/护眼主题、中英文界面与紧凑分栏设置中心；`Ctrl+Alt+Z` 呼出分栏 Spotlight 快捷搜索窗，左侧检索、右侧实时预览速览卡。
- **安全边界与 Zotero 10 授权**：文件核验在解析真实路径后强制复查白名单文档后缀，阻断软链接伪装、UNC/设备路径与 `file://host/` 泄露；收口生产严格 CSP、窗口导航/重定向与权限拦截、绝对系统路径调用与受控 IPC 错误码；遵守 Zotero 返回的 `remember` 标志，记住授权经 Windows DPAPI 加密保存于 `userData/zotero-auth.json`，重启无需重复弹窗，遇 `401` 自动失效重授，并支持在设置中一键撤销。
- **稳健运行引擎与高分屏离线安装向导**：启动采用 `boot-settings` 毫秒级建窗、后台双队列分离慢同步与快操作、Worker 崩溃自动恢复、后台轻量版本预检与常驻按需 STA 剪贴板复用；Windows NSIS 离线安装向导启用原生高分屏 DPI 感知、3 倍品牌位图与 GDI `HALFTONE` 抗锯齿重采样，完整内置运行时、Inter 离线字体、图标与第三方许可；Windows「安装的应用」名称纯净显示 `Zotero File Explorer`。

[版本记录](docs/releases/README.md) · [返回项目首页](README.md)
