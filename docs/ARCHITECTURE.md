# Electron 架构与扩展位置

Python/Qt 已在 bcfca9c 完整存档。新版采用 Electron + React + TypeScript + Vite，版本源为根 package.json，不迁移旧版缓存。

## 模块

| 模块 | 职责与扩展位置 |
|---|---|
| shared/models.ts | 实例/库/条目身份、配置、跨进程数据 |
| shared/classification.ts | 排除不支持类型，再手动确认、按序规则、保守后缀识别 |
| shared/search.ts | NFKD 去音标、大小写折叠、多词 AND、引号短语、精确标签/分类 |
| main/local-api.ts | GET-only 回环 HTTP，拒绝代理、重定向和实例漂移 |
| main/sync.ts | 个人/群组分页、增量读取、版本/条目清单围栏 |
| main/paths.ts | profiles.ini/prefs.js 探测、路径回退、真实文件验证和限量读取 |
| main/store.ts / library-index.ts | 独立 JSON 原子存储和后台内存投影；无需原生 SQLite 编译 |
| main/paper-cards.ts / card-transfer.ts | 标记卡识别、多卡选择、授权上传、版本及 MD5 冲突保护、回读确认 |
| main/index.ts / window-shell.ts / windows-files.ts | 窗口、托盘、热键、IPC、文件剪贴板和拖放 |
| preload/index.ts | 白名单动作和事件订阅；不暴露 Node 或原始 ipcRenderer |
| renderer/features | 文献区、虚拟树、多卡工作室、设置和 Spotlight |
| renderer/styles / i18n | 统一材质与动效令牌、四种主题、双语文案 |

路径均相对 src。网络、文件验证和查询在独立 worker。页面搜索约 120ms 防抖并丢弃过期回包，预览也拒绝过期回包。

## 数据和一致性

数据位于 %APPDATA%/ZoteroFileExplorer-Electron：settings.json、index.json、overrides.json、local-stars.json、drafts.json。写入先独占临时文件、fsync，再替换。损坏文件加 .invalid-时间 留存并显示提示。

同步先读完整条目版本清单，再读变更和分类，解析附件路径，最后复查清单；所有库通过后才提交快照。失败保留旧索引，重建保留星标、手动覆盖和草稿。不复制用户附件库。

文件动作只接受当前索引身份，操作前重新检查绝对路径、存在、可读和去重。CF_HDROP 经隐藏 STA PowerShell 写入并回读核对，Preferred DropEffect 为 Copy。base64 JSON 从 stdin 传入，文件名不参与命令拼接。

## 速览卡写入

只允许个人库、有效实例和非附件父条目。卡片必须是 imported_file Markdown 子附件，且带 zfe-paper-card/旧标记，或 PaperCard.md 含有效 frontmatter；普通 Markdown 不成为卡片。

草稿按完整身份独立保存。写入前重新核对父条目、候选集合、正文 MD5 和版本；创建、更新及上传注册使用条件请求。授权密钥仅存在工作线程内存，遵守 remember 标志。上传目标必须等于当前回环实例的 local/uploads/…，拒绝远程目标。回读相同正文后才报告成功；冲突时展示当前正文并保留草稿。

内联预览上限 256 KiB，编辑器上限 4 MiB。Markdown 不执行 HTML、脚本，不加载图片或可导航文件链接。云端同步由 Zotero 管理。

## 打包和原生边界

NSIS 使用独立 AppId，包含 Electron/Chromium/Node.js、字体、图标和许可。build:exe 验证封装程序后才替换唯一安装包。开发依赖首次需要下载，安装器不下载运行组件。

原生拖放使用 Electron startDrag。[Electron 45.5.0 的源码](https://github.com/electron/electron/blob/v45.5.0/shell/browser/ui/drag_util_views.cc)声明 COPY | LINK，不暴露 Qt CopyAction-only 参数，页面 effectAllowed 不能作为原生接收端验收；跨应用、Shift/Alt 修饰键和取消行为需实测。本软件从不实现原件移动或删除。

实现参考 [Electron 安全文档](https://www.electronjs.org/docs/latest/tutorial/security)和 [NSIS 打包文档](https://www.electron.build/nsis/)。

[返回开发手册](development/README.md) · [返回文档导航](README.md)
