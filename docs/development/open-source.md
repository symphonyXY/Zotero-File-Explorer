# GitHub 开源准备

首个公开源码基线为 Electron 1.0.0；当前版本为 1.0.1，交付见[1.0.1 版本记录](../releases/v1.0.1.md)。公开仓库为 [symphonyXY/Zotero-File-Explorer](https://github.com/symphonyXY/Zotero-File-Explorer)，安装器与校验文件由 [v1.0.1 Release](https://github.com/symphonyXY/Zotero-File-Explorer/releases/tag/v1.0.1)分发，源码可从相同标签获取。本机原开发分支及已有工作区改动保留，公开主分支使用不连接旧历史的新根提交。

2026-11-28 首版同步将彩色托盘及宽版等比安装向导并入同一 1.0.0，公开 CHANGELOG 按首版能力组织，开发验证记录保留各阶段事实。首版发布时 main 与 v1.0.0 指向同一无父提交，源码附件从该提交直接导出，安装器及校验附件同步更新。执行前保存本机完整历史、当前文件与原远端镜像、Release 元数据和附件；最终远端提交、附件哈希、CI 及维护清单保存在项目外本轮发布目录。已有 Dependabot PR 和分支保留，不并入此次交付。

## 文件范围

提交 `src/`、`tests/`、`scripts/`、正式 `assets/`、`licenses/`、文档、安装定义、项目配置和锁文件。根目录保留 README、贡献指南、安全说明、行为准则、MIT 和第三方许可。安装包通过后续 Release 附件分发，配套提供 SHA256SUMS.txt。

开发依赖 `node_modules/` 与唯一成品 `release/` 留在本机并由 Git 忽略。索引、草稿、授权信息等运行数据仍在 userData，不能复制进仓库。数据库及 WAL/SHM、转储、日志、私钥、个人 `.env` 和本地 `data/` 均排除；`.env.example` 只允许放无密钥的模板。

## 本次整理

已核实 `assets/icons/concepts/2026-11-26/` 与 `2026-11-28-glass/` 是未采用的图标提案，正式 B v2 源图和全部运行资产另有保留。两批提案与旧 `scripts/build_icon_candidates.py` 在项目外逐文件复制、核对 SHA-256 后删除。正式导出用 `npm.cmd run icons:build`，不需要 Qt/Python。

重复的 `docs/releases/v1.1.0.md` 已删除，其历史事实统一在 [Python 历史存档](../releases/python-archive.md)维护；当前 1.0.0 与历史 Electron 2.0.0 交付记录保留。既有候选目录的删除属于前序工作，没有重复计入本次清理。

删除和保留范围、验证结果、项目外恢复点及清单标识见[机器整理记录](../validation/open-source-cleanup.json)。完整绝对路径及文件哈希仅写入 `%LOCALAPPDATA%/ZoteroFileExplorer-Maintenance/`，公开文档使用环境变量占位，避免泄露本机用户名。

## 提交前验证

```powershell
npm.cmd run typecheck
npm.cmd test
npm.cmd run build
npm.cmd run smoke
npm.cmd run check:docs
npm.cmd run check:repo
npm.cmd run release:verify
git diff --check
git status --short
```

`check:repo` 检查当前已跟踪及未忽略的新文件，拒绝误提交的本地数据、构建产物、超过 10 MiB 的文件、个人主目录绝对路径和常见访问令牌/私钥格式；只输出文件名与规则，不输出敏感正文。GitHub Windows 检查也运行此入口。

这项检查不遍历 Git 历史、忽略文件或图片内容，也不替代完整密钥审计。文件整理阶段检查 674 个历史文本对象，发现 4 个旧报告对象含个人主目录路径，未命中已检查的常见令牌/私钥格式；细节及覆盖范围记在机器整理记录中。原 Git 历史仅在本机维护备份及原开发仓库保留供恢复，不作为公开提交的父历史。

源码附件 `release/ZoteroFileExplorer-Source-1.0.0.zip` 仅打包通过检查的当前文件，包含点文件、GitHub 工作流和锁文件，不带 `.git/` 或历史报告对象；配套 `.zip.sha256` 单独校验。历史恢复命令仅对原开发仓库及项目外备份有效，在新的公开仓库无法访问旧恢复点。安装包的 SHA256SUMS.txt 仍只校验安装器。

## 公开历史与发布流程

2026-11-28 首次发布按当时用户要求，仅保留 Electron 1.0.0 的根提交、主分支和 v1.0.0 标签；旧 Python Release、旧标签和旧 Actions 记录不保留在公开入口。执行前在项目外保存原远端镜像、Release 元数据与附件，以及当前本机源码、补丁和完整历史 bundle。

发布前重新执行 `build:exe`（含类型检查、测试、构建、离线 NSIS 和封装冒烟），另运行开发冒烟、合成库基准及公开文件检查。使用带预期 SHA 的原子推送替换公开引用；Release 先保存为草稿，上传并核验附件，确认新提交的 GitHub Actions 成功后公开。

旧提交从分支和标签移除后，GitHub 可能仍保留按 SHA 访问的缓存对象。普通仓库操作不能承诺立即从服务器物理擦除，相关机制见 [GitHub 历史数据移除说明](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/removing-sensitive-data-from-a-repository)。原开发仓库不要再执行 `push --all`、`push --mirror` 或合并旧历史到公开主分支。

发布的最终远端引用、Release/附件 ID、校验值、CI 结果及清理清单保存在本机 `%LOCALAPPDATA%/ZoteroFileExplorer-Maintenance/` 的本轮发布目录中。以前的本地交付记录保留其原日期与验证事实，不改写成新的远程结果。真实 Zotero 写入、外部鼠标拖放和全新断网电脑安装仍按[测试边界](testing.md)单独验收。

[安全清理](maintenance.md) · [返回开发手册](README.md) · [返回文档导航](../README.md) · [返回项目首页](../../README.md)
