# 测试与验收边界

```powershell
npm.cmd run typecheck
npm.cmd test
npm.cmd run build
npm.cmd run smoke
npm.cmd run benchmark
npm.cmd run check:docs
npm.cmd run check:repo
```

制作安装包时运行 `npm.cmd run build:exe` 与 `npm.cmd run release:verify`。前者解开生成的 NSIS，核验内部归档、主程序和应用清单版本，检查字体、图标、运行时和许可，再启动封装程序做桌面冒烟。后者回读当前版本目录的 SHA-256 清单。发布回归用合成数据覆盖哈希不符、清单文件名错误、交付不完整、保留旧版和同版本重复打包。

单元测试覆盖保守后缀、规则优先级、归一化/短语/精确筛选、回环 URL、防重定向/实例漂移/分页版本、路径边界、预览上限、独立星标、损坏文件保留及卡片授权/冲突/多卡/远程上传拒绝。

smoke 通过 Playwright 启动真实 Electron，在独立合成库中检查虚拟列表、快捷键、多选、Windows 文件剪贴板、设置回滚、工作室编辑、草稿及独立快捷窗。入口为 `scripts/smoke.mjs`，交互场景放在 `tests/electron/`。

构建后运行 `node scripts/capture-readme-screenshots.mjs`，脚本以 `out/qa/` 下的独立示例库拍摄四张 README 展示图，写入 `docs/screenshots/`。截图会话关闭原生 DWM acrylic 并保留 CSS 材质。逐张复核后再提交配图。封装冒烟使用自己的合成库，打包脚本在新版本交付时将本次验收截图归档至 `docs/validation/`。

打包时对 win-unpacked 中的封装 EXE 再执行。需要可用的 Windows 剪贴板会话；失败不得删除或忽略测试。

## 桌面专项回归

先构建当前源码，然后运行 `npm.cmd run smoke`。开发版冒烟会串行执行下列三个场景，也可单独运行以复现问题。每个脚本使用自己的合成配置和附件。测试窗口会接收键盘事件，文件复制测试会实际使用系统剪贴板。

```powershell
node scripts/check-draft-session.mjs
node scripts/check-workspace-session.mjs
node scripts/check-page-session.mjs
```

- 草稿测试从两张旧格式草稿进入工作室，向独立回环测试服务统计正式保存请求。通过合成目录制造落盘失败，检查恢复到原卡、复制正文与重试。随后正常退出，重启 Electron，从编辑器逐字核对两篇正文。
- 工作区测试核对 Windows 文件剪贴板的路径与复制效果，检查混合选区、重新定位和原批次重试，并在 1251、1250、1000、850 CSS 像素宽度验证键盘遍历、焦点与滚动位置。
- 分页测试构造 20,001 篇文献，把同名同条目键的两篇论文放进两个库，在页末展开三个附件并核对跨页选择与复制。常规 smoke 另用延迟的桥接回执测快捷窗改词、输入法事件和迟到页。

## 性能测量

`npm.cmd run benchmark` 使用 500、5,000、20,000 和 20,001 篇合成库。每档分别记录索引投影、25 次新查询的中位数和 P95、主窗和快捷窗实际返回条数、两种序列化体积、六次输入到首批 DOM 更新、Chromium Paint 和渲染事件循环延迟。500 篇额外比较共享路径与 500 个独立原件路径。最后一档还核对分页返回的全部论文身份。

设置环境变量 `ZFE_BENCHMARK_BASELINE` 指向已构建的分页改造前应用目录，可用同一份合成库对照运行旧界面和当前界面。机器结果写入 `out/qa/performance.json`，需要留作交付证据时在维护清理前存入验证目录。物理显示帧率、IPC 实际传输字节和冷盘速度需要各自的测量条件。[本次分页测量](../validation/paged-library-performance.json)

真实 Zotero 同步和写入授权、鼠标拖到 Explorer/微信、多文件/中文/空格/Shift/Alt/取消行为、新电脑断网安装、多 DPI、热键冲突、自启和覆盖安装属于单独实机验收，不以模拟服务替代。

[本轮结果](../validation/README.md) · [返回开发手册](README.md) · [返回文档导航](../README.md)
