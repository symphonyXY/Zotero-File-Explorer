# 贡献指南

欢迎提交可复现的问题、文档改进和 Pull Request。先阅读 [AGENTS](AGENTS.md)、[开发手册](docs/development/README.md)和[行为准则](CODE_OF_CONDUCT.md)。较大的功能或架构调整请先在 Issue 中说明场景与兼容影响。

## 开发流程

1. Fork 仓库，在自己的功能分支开发。使用 Windows x64 和 Node.js 26，在 PowerShell 运行 `npm.cmd ci`、`npm.cmd run dev`。
2. 保持 Electron 分层、原件只读、本机 API 围栏及独立星标/草稿。依赖使用精确版本并提交 lock 文件，不引入本机编译步骤。
3. 只用合成夹具复现。不要提交真实 Zotero 库、授权密钥、个人路径、node_modules、out 或 release。
4. 运行以下检查，并在 PR 中区分已通过、失败和未执行项。界面改动应提供脱敏截图及真实 Electron 冒烟结果。

```powershell
npm.cmd run typecheck
npm.cmd test
npm.cmd run build
npm.cmd run smoke
npm.cmd run benchmark
npm.cmd run check:docs
npm.cmd run check:repo
```

改动安装定义或系统集成时另运行 `npm.cmd run build:exe`。原生剪贴板测试需要交互桌面；真实 Zotero 写入和外部鼠标拖放属于手动验收，不能以模拟通过代替。完成后按[维护说明](docs/development/maintenance.md)预览并应用本轮已验证产物的清理。

## 提交与审查

每个 PR 聚焦一个问题，写明触发条件、最终行为、验证和未测边界。功能变化记入 [CHANGELOG Unreleased](CHANGELOG.md#unreleased)，更新唯一对应的专题文档。不要擅自升版、创建发布标签或删除未知文件。保护已有并发改动，结构调整前保存恢复点。

提交的贡献按本项目 [MIT 许可证](LICENSE)提供；引入第三方内容时保留来源与许可证并更新[第三方许可](THIRD_PARTY_NOTICES.md)。

[返回项目首页](README.md)
