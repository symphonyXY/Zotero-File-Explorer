# Electron 架构与扩展位置

本项目采用 Electron + React + TypeScript + Vite，版本源为根目录 `package.json`。

## 模块

| 模块 | 职责与扩展位置 |
|---|---|
| `shared/models.ts` | 实例/库/条目身份、配置、跨进程数据 |
| `shared/classification.ts` | 排除不支持类型，再手动确认、按序规则、保守后缀识别 |
| `shared/search.ts` | NFKD 去音标、大小写折叠、多词 AND、引号短语、精确标签/分类 |
| `main/local-api.ts` | GET-only 回环 HTTP，拒绝代理、重定向和实例漂移 |
| `main/sync.ts` | 个人/群组分页、增量读取、版本/条目清单围栏 |
| `main/paths.ts` | `profiles.ini`/`prefs.js` 探测、路径回退、真实文件验证和限量读取 |
| `main/store.ts` / `library-index.ts` | 独立 JSON 原子存储和后台内存投影、单篇 O(1) 重投影；无需原生 SQLite 编译 |
| `main/paper-cards.ts` / `card-transfer.ts` | 标记卡识别、多卡选择、DPAPI 加密记住授权与一键撤销、移入回收站、版本及 MD5 冲突保护、回读确认 |
| `main/index.ts` / `window-shell.ts` / `windows-files.ts` | 窗口、托盘、热键、IPC、DPAPI 加密凭据持久化、Worker 崩溃自愈、常驻按需 STA 文件剪贴板和拖放 |
| `preload/index.ts` | 白名单动作和事件订阅；不暴露 Node 或原始 `ipcRenderer` |
| `renderer/features` | 紧凑三列虚拟文献表、速览卡悬停浮窗、置顶速览记忆卡、空格大卡、实时拖拽多卡工作室、分栏设置和分栏 Spotlight |
| `renderer/styles` / `i18n` | Apple OS 27 液态玻璃与物理弹簧令牌、四款系统强调色、四种主题、双语文案 |

路径均相对 `src`。网络、文件验证和查询在独立 worker。输入后约 120ms 发起查询。每个窗口只保留本次查询的一份排序，主窗每次取 200 篇，快捷窗最多取 100 篇。新过滤条件立即使旧页面失效，索引更新也会作废两个窗口的查询编号。全选操作可按编号分批取回精简身份。附件行只参与显示与选择，分页偏移和总数始终按论文计算。

## 数据和一致性

数据位于 `%APPDATA%/ZoteroFileExplorer-Electron`：`settings.json`、`index.json`、`overrides.json`、`local-stars.json`、`drafts.json`（未保存防丢草稿）与 `zotero-auth.json`（DPAPI 加密的 Zotero 10 授权密文）。写入先独占临时文件、`fsync`，再替换，并在 Windows 瞬时占用时短暂重试。损坏文件加 `.invalid-时间` 留存并显示提示。

同步先读完整条目版本清单，再读变更和分类，解析附件路径，最后复查清单；所有库通过后才提交快照。失败保留旧索引，重建保留星标、手动覆盖和草稿。不复制用户附件库。

文件动作只接受索引身份。发起复制时固定文献和附件键，工作线程分组查验绝对路径、拒绝 UNC/设备路径，并在 `realpath` 后强制复查文档白名单后缀且去重。全部查完后，主进程通过系统绝对路径常驻按需 STA PowerShell 进程写入 `CF_HDROP`，回读路径列表和 `Preferred DropEffect` 的 Copy 标志。全部不可用时直接返回明细。重试会重新核验原批次。base64 JSON 从 stdin 传入，文件名不参与命令拼接。

## 速览记忆卡与 Zotero 10 双向写入

正式保存的速览卡 `PaperCard.md` 直接存于 Zotero 10 个人库附件存储目录（仅存一份，支持安全移入 Zotero 回收站）；支持在右侧速览面板与工作室管理一句话总结、阅读状态、重要度、记忆词与正文模块，自动提取 Zotero 摘要/高亮线索，支持单篇或全库导出 Markdown 与离线 AI 提炼回填。写入严格限定个人库、有效实例和非附件父条目；卡片必须是 `imported_file` Markdown 子附件，且带 `zfe-paper-card` 标记，或 `PaperCard.md` 含有效 frontmatter；普通 Markdown 不成为卡片。

草稿按完整身份独立保存。渲染器跟踪每张卡的最新编辑版本，工作线程串行替换草稿文件。正常退出先冻结输入，等待主窗按本次退出编号确认各卡落盘，再排空工作线程。失败时保留窗口和正文。

正式写入 Zotero 10 前重新核对父条目、候选集合、正文 MD5 和版本。创建、更新及上传注册使用条件请求。授权严格遵守 Zotero 返回的 `remember` 标志：一次性授权仅在单次保存作用域内驻留内存并立即销毁；用户勾选记住后，密钥经主进程 Windows DPAPI (`safeStorage`) 加密保存于 `userData/zotero-auth.json` 供重启后复用，遇 `401` 自动失效并单次重授，且支持在设置中一键彻底撤销。上传目标必须等于当前回环实例的 `local/uploads/…`，拒绝远程目标。回读相同正文后才报告成功。冲突时展示当前正文并保留草稿。

内联预览上限 256 KiB，编辑器上限 4 MiB。Markdown 不执行 HTML、脚本，不加载图片或可导航文件链接。云端同步由 Zotero 管理。

## 打包和原生边界

NSIS 使用独立 AppId，内置 Electron、Chromium、Node.js、离线字体、图标和许可。开发工具首次准备时需要下载依赖。运行 `build:exe` 会验证封装程序并生成对应版本的离线安装包。目录和校验规则见[安装包说明](development/installer.md#分发文件与校验)。

原生拖放使用 Electron `startDrag`。[Electron 45.5.0 的源码](https://github.com/electron/electron/blob/v45.5.0/shell/browser/ui/drag_util_views.cc)声明 `COPY | LINK`，页面 `effectAllowed` 不能作为原生接收端验收；跨应用、Shift/Alt 修饰键和取消行为需实测。本软件从不实现原件移动或删除。

实现参考 [Electron 安全文档](https://www.electronjs.org/docs/latest/tutorial/security)和 [NSIS 打包文档](https://www.electron.build/nsis/)。

[返回开发手册](development/README.md) · [返回文档导航](README.md)
