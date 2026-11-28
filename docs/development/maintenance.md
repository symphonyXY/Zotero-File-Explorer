# 维护与安全清理

每次任务结束执行清理预览，再应用仅经验证的本轮输出；保存删除/保留清单并检查 Git。

~~~powershell
.\scripts\clean.ps1
.\scripts\clean.ps1 -Apply
git status --short
git diff --check
git ls-files -ci --exclude-standard
~~~

新 clean.ps1 通过 Node 清理已知 out/qa 生成文件，不依赖旧 Python 环境。未知文件保留。其他明确目标由 scripts/safe-clean.mjs 逐文件校验绝对边界、父链接、大小/mtime/SHA-256，先独占写清单再删除；默认拒绝 reparse 和硬链接。

历史迁移曾额外核验 pytest current 链接，只解除链接本身，不遍历目标。硬链接仅在所有名字都位于已授权删除清单内时删除。不得把迁移例外当成日常广泛清理授权。

清单保存在 %LOCALAPPDATA%/ZoteroFileExplorer-Maintenance，避免清理工作目录时丢失凭证。构建和测试执行期间不得并行清理。保留源码、素材、用户数据、未知文件、开发依赖和唯一安装包；不接触 Zotero 数据库和原始附件。

历史迁移按当时授权移除了旧 .venv、Qt/Python 运行源码、旧构建/归档；恢复源码可使用 Git 历史，旧配置/缓存未迁移。历史凭证按原事实保留，不覆盖为当前结果。

开源整理核实并移除了未采用图标提案、旧 Qt 候选导出脚本及重复历史说明；删除前的工作区补丁、未跟踪文件和逐文件备份均保存在项目外。当前删除/保留范围、清单与验证见[开源准备专题](open-source.md)及[本轮机器记录](../validation/open-source-cleanup.json)。未知文件仍保留。

[清理结果](../validation/cleanup.json) · [返回开发手册](README.md) · [返回文档导航](../README.md)
