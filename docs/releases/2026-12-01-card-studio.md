# 2026-12-01 · 侧栏与速览卡更新（Unreleased）

后续已按用户要求升级为 [1.0.1](v1.0.1.md)；本页及 card-studio.json 保留此前 1.0.0 本地交付事实。

本次交付仍使用 package.json 中的 1.0.0，保持当前 main 分支，已重建新版离线安装包；没有创建版本标签、推送或远程发布。

## 本地改动

- 侧栏可点击文字统一为 14px，辅助字号至少 12px；默认宽度 256px，支持 180–380px 拖动。
- 速览卡改为分块、分屏和阅读三种模式。四套双语模板、十个常用模块、自定义及默认模板通过原有设置服务持久化；旧设置缺失字段自动补全，损坏内容保留。Markdown 转换保留 frontmatter、导语、子标题、代码围栏与换行。
- 新增隔离截图脚本和四张高清界面实拍。仅截图会话关闭 DWM acrylic，生产桌面材质保持原行为；README 中英文对齐，使用说明与 Unreleased 日志同步更新。

具体操作以[使用说明](../user/user-guide.md)为准；截图复现与测试边界以[测试规范](../development/testing.md)为准。

## 验证证据

按顺序通过类型检查、103 项单元测试、生产构建、开发 Electron 冒烟、文档链接与仓库检查；另完成 500 / 5000 / 20000 篇索引基准。构建成功，保留 Vite 的主包超过 500 kB 提示。测试中使用独立示例文件，原始示例附件 SHA-256 保持不变。

[机器证据](../validation/card-studio.json)保存本次冒烟、基准、截图尺寸与 SHA-256。paint、事件循环延迟和显示 FPS 未测量，不用查询耗时推断帧率。本次正式打包已通过类型检查、103 项测试、第三方许可汇总、安装器素材生成、生产构建、离线 NSIS 打包和封装 EXE 冒烟。真实 Zotero 授权写入、外部鼠标拖放、全新断网电脑安装及多 DPI 手工检查仍未执行。

## 离线安装包（本地交付）

- 路径：`release/ZoteroFileExplorer-Setup.exe`，版本保持 **1.0.0**。
- 文件大小：**122,995,913 字节**（约 117.30 MiB）。
- SHA-256：`89459dd870410e0a4b3e2b5c43a487c451ed2a06f515b291b30bc8f8147eaa45`。
- [安装包记录](../validation/installer.json)日期为 2026-12-01，由打包脚本自动生成，`offlineNsis=true`；[封装冒烟报告](../validation/smoke-packaged.json)确认 `packaged=true`、`version=1.0.0`、`errors=[]`。
- `npm.cmd run release:verify` 已通过，`release/SHA256SUMS.txt` 与成品哈希一致。构建时需要的工具不影响成品内置离线运行时；全新断网机器实际安装仍属未执行的手工项目。

## 正式配图

- [浅色主窗](../screenshots/workspace-light.png)：3278 × 2080，完整导航、多样化文献与速览卡预览。
- [分块工作室](../screenshots/studio-blocks.png)：3278 × 2080，模板入口、模块工具、结构化笔记与折叠状态。
- [深色设置](../screenshots/settings-dark.png)：3278 × 2080，外观、通透度及分类规则。
- [独立快捷窗](../screenshots/quick-search.png)：1758 × 1040，搜索与三条结果。

四张均使用工具逐张打开核验，未见彩色线条花屏、关键文案截断或控件重叠。打包前后核对上述四张正式配图的 SHA-256，全部保持原样。旧 docs/validation/workspace-light.png / studio.png 路径本次由封装冒烟截图更新，已逐张查看并确认清晰无花屏，原有文档链接继续有效。

## 清理与保留

源码验证阶段曾按预览 / Apply 清理 399 个 QA 文件，合计 53,178,014 字节，凭证保留在机器记录的 `cleanup` 中。

本次打包脚本在封装冒烟和成品校验通过后，按安全清单删除 106 个 out 构建中间文件，合计 501,527,482 字节，结果为 completed=true；不再保留上一阶段的 out 生产构建目录。任务末尾再次运行 clean.ps1 预览，核对为 0 个剩余 QA 文件后完成 Apply（0 文件、0 字节）；凭证记入机器记录的 `packaging.maintenance`。

保留全部预期源码、测试、脚本、正式文档与配图、开发依赖，以及 release 下的新安装包、SHA256SUMS.txt 和既有源码 ZIP / 校验文件。真实 Zotero 数据及原始附件未被清理。打包前的工作区补丁、未跟踪文件备份与配图哈希存于外部检查点，路径标识见[机器证据](../validation/card-studio.json)。

[返回版本记录](README.md) · [返回文档导航](../README.md) · [返回项目首页](../../README.md)
