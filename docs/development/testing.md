# 测试与验收边界

```powershell
npm.cmd run typecheck
npm.cmd test
npm.cmd run build
npm.cmd run smoke
npm.cmd run benchmark
npm.cmd run check:docs
npm.cmd run build:exe
npm.cmd run release:verify
```

发布校验测试使用独立合成 EXE，覆盖标准 SHA-256 向量、过期/被改动的文件和不允许的清单文件名。`release:verify` 回读当前发布清单，不会改写安装包。

单元测试覆盖保守后缀、规则优先级、归一化/短语/精确筛选、回环 URL、防重定向/实例漂移/分页版本、路径边界、预览上限、独立星标、损坏文件保留及卡片授权/冲突/多卡/远程上传拒绝。

smoke 通过 Playwright 启动真实 Electron，使用独立临时合成目录；覆盖虚拟列表、快捷键、展开、多选、真实 CF_HDROP 写入回读、主题/语言预览及 Esc 回滚、工作室分块/分屏/阅读、模板持久化与草稿、隔离页面和独立快捷窗。构建后可运行 `node scripts/capture-readme-screenshots.mjs`，在 out/qa 下的独立示例目录中生成四张 README 配图；截图会话关闭原生 DWM acrylic 并保留 CSS 材质，不改生产窗口。输出位于 docs/screenshots，并更新旧主窗/工作室配图路径；逐图人工查看后才交付。

打包时对 win-unpacked 中的封装 EXE 再执行。需要可用的 Windows 剪贴板会话；失败不得删除或忽略测试。

benchmark 使用 500/5000/20000 篇合成文献，区分索引投影、查询和内存。共享少量合成附件路径可复现查询，不代表 2 万个真实文件的冷盘速度。未测 paint、事件循环或显示帧率时必须标明。

真实 Zotero 同步和写入授权、鼠标拖到 Explorer/微信、多文件/中文/空格/Shift/Alt/取消行为、新电脑断网安装、多 DPI、热键冲突、自启和覆盖安装属于单独实机验收，不以模拟服务替代。

[本轮结果](../validation/README.md) · [返回开发手册](README.md) · [返回文档导航](../README.md)
