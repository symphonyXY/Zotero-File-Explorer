# 版本演进

`package.json` 是唯一版本源，采用 SemVer（`MAJOR.MINOR.PATCH`）。破坏性架构或缓存兼容变化递增 `MAJOR`，兼容新功能递增 `MINOR`，修复缺陷递增 `PATCH`。维护不随意升版。

当前首个正式基线版本为 **`1.0.0`**（2026-12-09），作为全新独立首版发布。[1.0.0 交付说明](../releases/v1.0.0.md)

新改动先记入 `CHANGELOG.md` 的 `Unreleased` 小节。确定发版时，将对应条目归入该版本，在 `docs/releases/vX.Y.Z.md` 编写中文说明，记录日期、用户可见的变化、安装方式与验收边界。打包流程会把这份说明复制到 `release/vX.Y.Z/RELEASE_NOTES.md`。安装包及本机校验清单由 Git 忽略。[安装包说明](installer.md#分发文件与校验)

最新打包、冒烟与载荷核验报告统一从[验证记录](../validation/README.md)进入。

[版本记录](../releases/README.md) · [返回开发手册](README.md) · [返回文档导航](../README.md)
