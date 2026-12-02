# 维护与安全清理

结构调整前先用 `git status --short --branch` 和 `git diff` 确认当前分支、改动归属与恢复点。干净工作区可以沿用当前提交。任务完成且所有构建和测试已结束后，预览本轮生成文件，核对范围，再应用清理并检查 Git。

~~~powershell
.\scripts\clean.ps1
.\scripts\clean.ps1 -Apply
git status --short
git diff --check
git ls-files -ci --exclude-standard
~~~

`clean.ps1` 清理已知的 `out/qa/` 生成文件和 `out/installer-ui/` 中的两个生成模板 `modern.exe`、`modern_headerbmpr.exe`。未知文件保留。`scripts/safe-clean.mjs` 逐文件核验绝对边界、父目录、大小、修改时间和 SHA-256，写入清单后才删除。日常清理遇到链接会停止。

历史迁移曾额外核验 pytest current 链接，只解除链接本身，不遍历目标。硬链接仅在所有名字都位于已授权删除清单内时删除。不得把迁移例外当成日常广泛清理授权。

删除和保留清单保存在 `%LOCALAPPDATA%/ZoteroFileExplorer-Maintenance`。源码、正式素材、开发依赖、各版成品和未知文件都应保留。清理项目已有文件需要先列出路径、用途及理由，按已获授权的范围处理。用户数据、Zotero 数据库及原始附件不在项目清理范围内。

## 安装包保留与回收

本地打包保留各版本目录、旧布局的 1.0.1 安装器及其 `SHA256SUMS.txt`。日常清理只处理本轮可重建的中间文件。

以后正式发布新版，并从正确仓库核实正式标签、可下载的安装器及其 SHA-256 后，才可按三段数字比较更旧的版本目录。只检查 `release/` 的直接子目录，核实绝对路径、目录中每个文件的用途及链接状态。仅将确认只含该版交付物的普通目录逐版移入 Windows 回收站，并保存实际去向。散文件、未知内容、链接和待发布版本保留。远端核验或回收失败时保留现场。

历史迁移按当时授权移除了旧 .venv、Qt/Python 运行源码、旧构建/归档；恢复源码可使用 Git 历史，旧配置/缓存未迁移。历史凭证按原事实保留，不覆盖为当前结果。

开源整理核实并移除了未采用图标提案、旧 Qt 候选导出脚本及重复历史说明；删除前的工作区补丁、未跟踪文件和逐文件备份均保存在项目外。当前删除/保留范围、清单与验证见[开源准备专题](open-source.md)及[本轮机器记录](../validation/open-source-cleanup.json)。未知文件仍保留。

[清理结果](../validation/cleanup.json) · [返回开发手册](README.md) · [返回文档导航](../README.md)
