# 总开发手册

当前开发路线为 Electron 1.0.1，唯一版本源是 package.json。原地迁移已获明确授权；旧 Python 恢复点 bcfca9c 仅在原开发仓库或项目外历史备份可用，不在公开仓库的新根提交中。

## 开发与验证

Node.js 26，PowerShell 使用 npm.cmd / npx.cmd，禁止引入需 node-gyp、Rust 或本机 C++ 编译的模块。npm.cmd ci 安装锁定依赖，npm.cmd run dev 打开开发窗口。

```powershell
npm.cmd run typecheck
npm.cmd test
npm.cmd run build
npm.cmd run smoke
npm.cmd run benchmark
npm.cmd run check:docs
npm.cmd run build:exe
```

只在独立合成测试数据中自动运行，不写真实 Zotero。build:exe 依次检查类型、测试、生产构建、NSIS 和封装程序；成功后 release 包含唯一安装包和配套 SHA256SUMS.txt，允许当前版本的源码 ZIP/校验文件成对保留。清理见维护页。

## 唯一专题入口

[架构与扩展](../ARCHITECTURE.md) · [编码规范](coding-standards.md) · [测试边界](testing.md) · [安全维护](maintenance.md) · [版本演进](versioning.md) · [安装向导](installer.md)

[GitHub 开源准备](open-source.md)：公开文件范围、过时文件整理和提交前检查。

[使用说明](../user/user-guide.md) · [验证证据](../validation/README.md) · [版本记录](../releases/README.md)

[返回文档导航](../README.md) · [返回项目首页](../../README.md)
