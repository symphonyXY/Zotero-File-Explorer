# 更新日志

采用 SemVer（MAJOR.MINOR.PATCH），package.json 是唯一版本源。未发布变更先进入 Unreleased。

## Unreleased

- 按用户要求重建公开仓库为当前 Electron 1.0.0 的单一根历史，统一源码/离线安装器附件与校验；旧 Python Release、标签及 Actions 记录在公开入口清除，原历史与附件在本机维护目录备份。流程见[开源准备](docs/development/open-source.md)。
- 打包收尾允许当前版本的源码 ZIP 与配套校验文件成对保留，继续拒绝其他未知输出，避免已有源码附件导致完成验收的安装器误报失败。

- 整理两批未采用图标提案、旧 Qt 图标导出脚本及重复历史说明，逐文件备份并保存清单；新增 check:repo 和 GitHub 检查，排除本地数据、个人路径与常见密钥格式。详见[开源准备](docs/development/open-source.md)。

- 发布目录补充 SHA256SUMS.txt；封装验收后自动生成、原子更新并回读校验，新增标准向量、篡改检测与文件名限制回归。

- 优化离线 NSIS 安装向导：新增品牌欢迎/完成页、双倍分辨率侧栏与页眉，统一中英文系统字体，补充安装范围、目录和首次使用提示。版本保持 1.0.0，验收见[安装界面](docs/development/installer.md)。

## 1.0.0 — 2026-11-28

本地 Electron 交付按用户要求统一设置为 1.0.0，作为后续公开源码的版本基线；未创建 Git 标签或 GitHub Release。历史 Python 1.0.0/1.1.0 与 Electron 2.0.0 的本地记录保留作开发历史，不代表当前版本。

- 删除原子岛及其悬停浮层，改用普通底部操作状态与错误重试。
- 通透度统一收进设置外观页；0% 为实底，100% 最通透，即时预览、保存应用和取消回滚。
- 修复只有少数面板响应材质参数的问题，统一窗口壳层与工具区，Windows 11 22H2+ 使用桌面 Acrylic，尊重系统透明偏好与高对比度。
- 采用 assets/icons 正式图标：窗口/任务栏/安装器多尺寸 ICO、界面 PNG 和独立深浅托盘 16/32px 资产。
- 重写 README，补齐贡献、安全报告、行为准则、编辑器设置、GitHub 模板和依赖更新配置，移除旧 Python 协作说明及公开报告中的本机用户名路径。
- 保留只读本机 API、原件复制/拖放、离线索引、独立星标、多卡工作室和本地草稿。

[本次交付与验证](docs/releases/v1.0.0.md) · [历史 Electron 迁移](docs/releases/v2.0.0.md) · [Python 历史](docs/releases/python-archive.md) · [返回项目首页](README.md)
