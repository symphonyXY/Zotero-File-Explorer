# 版本演进

package.json 是唯一版本源，采用 MAJOR.MINOR.PATCH。破坏性架构或缓存兼容变化用 MAJOR，兼容新功能用 MINOR，修复用 PATCH。维护不随意升版。

2026-11-28 按用户明确要求，将当前 Electron 应用、lock 文件与安装器版本统一为 **1.0.0**，作为后续开源基线。此次是显式版本重设，不按旧 2.0.0 号段继续。保持现有 Electron AppId 与独立 userData 目录。

旧 Python 1.0.0（2026-11-12）/1.1.0 与 Electron 2.0.0 的事实记录留在历史页及本机历史备份；不把旧验证报告改写成新版本结果。已安装旧 2.0.0 的设备覆盖/降版本安装需要单独实机验证。公开仓库按用户要求重建为当前版本的新根历史，仅使用 v1.0.0 标签与 Release，见[开源准备](open-source.md)。

2026-12-01 按用户明确要求升级为 **1.0.1**，同步 package.json、锁文件、界面版本展示和离线安装器，并发布 v1.0.1。后续版本记录见[1.0.1 交付页](../releases/v1.0.1.md)。

新变更先记 CHANGELOG Unreleased；交付后在 docs/releases/vX.Y.Z.md 记录日期、行为、验证和限制。安装包保存在本地 release，不进入普通 Git。后续版本从当前 1.0.1 继续按 SemVer 演进。

[版本记录](../releases/README.md) · [返回开发手册](README.md) · [返回文档导航](../README.md)
