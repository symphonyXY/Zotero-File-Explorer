# 验证记录

## 1.0.2 本地安装包 · 2026-12-02

Windows x64 安装器为 123,002,252 字节。已从该 EXE 解出内置应用，核对安装器、主程序和应用清单中的版本，验证归档完整性、6 份字体及运行时、图标、许可文件。开发版和封装版均已启动并通过桌面冒烟。125 项测试全部通过。手动升级和功能复核步骤见[中文版本说明](../releases/v1.0.2.md)。

4 档合成库基准再次通过，20,001 篇分 101 页取完。已核对本版的安装包指纹和旧版存档，清理清单随本地验收归档。真实 Zotero 授权、外部鼠标拖放、多 DPI 和全新断网系统安装仍待实机验证。[安装器与指纹](installer.json) · [安装包内容](installer-payload.json) · [封装冒烟](smoke-packaged.json) · [基准测量](performance.json) · [本版验收与清单位置](release-1.0.2.json)

## 2026-12-02 · 快捷搜索、速览卡与大库分页

本轮在 1.0.1 源码上使用隔离数据验证，包含快捷搜索键盘行为、两篇草稿退出重开、Windows 文件剪贴板和四种窗口宽度。分页对照使用四档合成库，20,001 篇分 101 页取回，末页 1 篇。各项实测数值、现场复核方法和设备验收状态见[本地交付记录](../releases/2026-12-02-workspace-optimization.md)及[分页性能机器记录](paged-library-performance.json)。

## 历史版本证据

1.0.1 的构建、开发/封装冒烟和维护结果见[1.0.1 交付页](../releases/v1.0.1.md)与[机器快照](release-1.0.1.json)。以下 1.0.0 描述保留原阶段事实，installer.json / smoke.json / smoke-packaged.json 为最新版本结果。

2026-12-01 已重建包含新版速览卡的 1.0.0 离线安装包，通过封装 EXE 冒烟与 release:verify；最新大小、哈希与清理凭证以 [安装包记录](installer.json)和 [本次机器证据](card-studio.json)为准。侧栏、速览卡及 README 更新见 [2026-12-01 本地交付](../releases/2026-12-01-card-studio.md)与[机器证据](card-studio.json)。以下保留首版阶段的验收事实。

当时版本按用户要求重设为 1.0.0。安装向导的后续优化与逐页验收见[安装界面专题](../development/installer.md)。本页记录本机验收事实；公开仓库的新根历史与 v1.0.0 Release 流程见[开源准备](../development/open-source.md)。历史迁移见[2.0.0 记录](../releases/v2.0.0.md)，Python 恢复点 bcfca9c 仅在原开发仓库或项目外备份可用。

### 1.0.0 已通过

1.0.0 首版同步已将彩色托盘和宽版安装器纳入同一套源码与附件；本轮本地验证和维护凭证见[首版交付记录](first-release.json)。当前安装器哈希见[安装器记录](installer.json)，各历史验证报告保留其阶段性校验值。

2026-11-28 的本地安装包包含安装界面加宽与图片比例修复；当时 UI、构建和清理证据见[安装向导修复记录](installer-ui/width-fix.json)。此前托盘与发布校验记录保留各自阶段的安装包哈希，当前哈希以[安装器记录](installer.json)为准。

同日托盘修复已将托盘与任务栏统一为彩色 ICO，并重建本地安装包；本轮检查、校验值和清理清单见[托盘修复记录](tray-color.json)。下文 `release-checksums.json` 保留较早发布阶段的事实，当前本地安装包以[安装器记录](installer.json)为准。

- TypeScript 类型检查、86 项业务、安全及发布校验测试、生产构建、check:docs 与 git diff --check。
- 开发 Electron 冒烟：[机器报告](smoke.json)。检查首页无原子岛/通透度滑杆、真实 CF_HDROP、虚拟列表、草稿、闪卡、受限 preload 和独立快捷窗。
- 通透度两端检查实际渲染像素及背景 alpha；覆盖保存、取消回滚、快捷窗同步和系统透明禁用回退。不同机器数值以机器报告为准。
- 图标导出及本机原生 32px 对照：Edge、Chrome 与本应用主体外接框均为 32×32；[所有 ICO 帧、裁切参数与哈希](icon-sizing.json)。正式源图不变，旧图标采用过程另见[历史记录](icons.md)。

离线 NSIS 打包与封装 EXE 冒烟已通过，[封装报告](smoke-packaged.json)确认 packaged=true、version=1.0.0 且 errors 为空。成品为本地 release/ZoteroFileExplorer-Setup.exe，PE FileVersion/ProductVersion 均为 1.0.0，校验见[安装包记录](installer.json)。安装器原生 32px 图标与正式 ICO 逐像素一致。

![设置（合成数据）](settings-dark.png)

当前 release 已补齐 SHA256SUMS.txt，完整重建后自动生成并回读验证；[发布校验与本轮清理记录](release-checksums.json)包含该阶段安装包哈希及清单路径。发布准备中完整 build:exe 已复跑通过；开发冒烟曾遇一次截图稳定帧超时，保留失败现场后完整复跑通过，未跳过检查。

### 1.0.0 合成库性能

[机器结果](performance.json)分别记录 500、5,000、20,000 篇的投影、查询与内存。合成记录共享少量附件，不能把投影时间解释为 2 万个真实文件的冷盘读取。CPU paint、事件循环延迟和显示 FPS 未测量，不据此宣传帧率。

### 1.0.0 未执行的手动验收

真实 Zotero 同步/授权写入与云同步；鼠标拖到 Explorer/微信及中文/空格/多文件/Shift/Alt/取消；全新断网电脑安装、多 DPI、高对比度真实桌面、系统图标缓存刷新、热键冲突、自启、卸载和旧 2.0.0 降版本覆盖。模拟系统事件回退通过不等于所有系统组合均已实测。

Electron startDrag 的接收端与修饰键仍需实测；文件剪贴板已验证 Preferred DropEffect=Copy，原始合成附件 SHA-256 保持不变。

### 1.0.0 清理与保留

本轮前置检查点保存在 `%LOCALAPPDATA%/ZoteroFileExplorer-Maintenance/20261128-112454-v1.0.0-checkpoint`，含已有工作区补丁、HEAD 与未跟踪正式资产。构建中间产物通过 scripts/safe-clean.mjs 保存绝对路径、大小、mtime 和 SHA-256 后删除；任务末尾 clean.ps1 预览与 Apply 均完成（剩余 0 个已知 QA 临时文件）；打包已按清单删除 107 个构建中间文件，501,413,908 字节。清单路径和保留项见[本轮维护摘要](maintenance-1.0.0.json)。

保留源码、正式图标/源图、未知 concepts、开发依赖、Git 历史和唯一新安装包。候选目录的删除在本轮开始前已存在，未扩大删除范围。历史迁移清理摘要见[历史凭证](cleanup.json)。

[返回开发手册](../development/README.md) · [返回文档导航](../README.md) · [返回项目首页](../../README.md)
