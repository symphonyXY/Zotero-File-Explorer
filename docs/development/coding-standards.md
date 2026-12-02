# 编码规范

TypeScript strict。领域纯函数放 shared；网络、文件检查、索引与卡片放工作线程；主进程只负责系统能力，页面只通过白名单 preload 调用。视图组件按功能拆分，颜色、材质和弹簧参数统一在 renderer/styles。

新模块按职责采用含义清楚的英文文件名。功能代码跟随现有 `src/` 分层放置，测试取样和模拟实现归入 `tests/electron/`。一个文件混合界面、系统调用和数据规则时，沿现有边界拆分。主题共用的值放在 `src/renderer/styles/tokens.css`。系统路径、草稿落盘或打包代码中的关键保护，用简短注释说明原因。

`src/renderer/styles/panels/` 按界面存放文献速览、设置、工作室、快捷窗和卡片工具样式。其入口 `panels.css` 明确载入顺序，跨面板的宽度适配放在 `panels/responsive.css`。

主窗样式从 `workspace.css` 载入。侧栏、标题栏、搜索工具栏、论文表格和背景动效分别放在 `workspace/` 内，跨区域布局与窄窗适配在最后载入的 `workspace/layout.css`。

所有文献身份包含实例、库、条目。原件只读，不向页面提供任意路径操作。自定义规则按顺序匹配，手动确认优先，内置保守识别不可被删除。同步在完整版本围栏后提交，星标/覆盖/草稿独立保存。

禁止在线字体、远程脚本、未清洗 Markdown HTML、页面 Node 集成、跟随 API 重定向或系统代理。异常转为可重试状态，不能吞掉保存失败。

依赖变动同时提交 package.json 和 lock；npx.cmd prettier --write 仅用于已知本轮修改的文件。结构调整前先检查 Git 并存档，保护并发新增文件。

[返回开发手册](README.md) · [返回文档导航](../README.md)
