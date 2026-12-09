# 维护与安全清理

结构调整前先用 `git status --short --branch` 和 `git diff` 确认当前分支、改动归属与恢复点。干净工作区可以沿用当前提交。任务完成且所有构建和测试已结束后，预览本轮生成文件，核对范围，再应用清理并检查 Git。

```powershell
node scripts/clean.mjs
node scripts/clean.mjs --apply
git status --short
git diff --check
git ls-files -ci --exclude-standard
```

`scripts/clean.mjs`（及其 PowerShell 包装入口 `scripts/clean.ps1`）清理已知的 `out/qa/` 生成文件和 `out/installer-ui/` 中的两个生成模板 `modern.exe`、`modern_headerbmpr.exe`。未知文件保留。`scripts/safe-clean.mjs` 逐文件核验绝对边界、父目录、大小、修改时间和 SHA-256，写入清单后才删除。日常清理遇到链接会停止。

删除和保留清单保存在 `%LOCALAPPDATA%/ZoteroFileExplorer-Maintenance`。源码、正式素材、开发依赖、已验收成品和未知文件都应保留。清理项目已有文件需要先列出路径、用途及理由，按已获授权的范围处理。用户数据、Zotero 数据库及原始附件不在项目清理范围内。

## 安装包保留与回收

本地打包按 `release/vX.Y.Z/` 独立分目录保存。日常清理只处理本轮可重建的中间文件。

以后正式发布新版，并从正确仓库核实正式标签、可下载的安装器及其 SHA-256 后，才可按三段数字比较更旧的版本目录。只检查 `release/` 的直接子目录，核实绝对路径、目录中每个文件的用途及链接状态；确认无误后再按已获授权方式回收旧版目录并记录实际清单。散文件、未知内容、链接和待发布版本保留。远端核验或回收失败时保留现场。

[验证记录](../validation/README.md) · [返回开发手册](README.md) · [返回文档导航](../README.md)
