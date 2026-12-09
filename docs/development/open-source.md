# GitHub 开源准备

当前公开源码基线为 Electron `1.0.0` 首版提交。[版本记录](../releases/README.md)

## 文件范围

源码、正式素材、合成夹具、安装定义、文档、许可及锁文件进入版本库。各目录用途见[项目分区](README.md#文件放在哪里)。

开发依赖 `node_modules/`、构建输出 `out/` 和各版成品 `release/` 由 Git 忽略。索引、设置、星标、未保存防丢草稿与 DPAPI 加密授权密文保存在本机 `userData`。数据库及 WAL/SHM、转储、日志、私钥、个人 `.env` 和本地 `data/` 均排除。`.env.example` 只允许放无密钥的模板。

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

## 发布流程

日常开发使用本地提交保存工作，按维护者明确授权决定是否同步远端与发布，保护主分支历史。准备正式发布时，先完成只读安全与合规体检，再运行 `build:exe`、开发冒烟、`check:docs`、`check:repo` 和 `release:verify`。在 GitHub Release 中上传已核验的同版安装包、`RELEASE_NOTES.md` 和 `SHA256.txt`，复用中文说明作发行正文，并检查对应提交的 CI。发布后核实可下载附件的哈希，再按[保留与回收规则](maintenance.md#安装包保留与回收)处理本地旧版本。

真实 Zotero 10 授权写入、外部鼠标拖放、多档显示缩放和全新断网电脑安装仍按[测试边界](testing.md)单独验收。

[安全清理](maintenance.md) · [返回开发手册](README.md) · [返回文档导航](../README.md) · [返回项目首页](../../README.md)
