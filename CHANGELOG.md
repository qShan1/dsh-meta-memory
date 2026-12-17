# 更新记录

本项目采用里程碑式版本管理：只在有明确发布内容时更新版本号，不为每个小修复单独递增。

## 1.0.0

首个公开版本。

- 包名统一为 `dsh-meta-memory`，工具统一为 `meta_memory_search`、`meta_memory_read`、`meta_memory_health`、`meta_memory_update`。
- 新增零依赖 stdio MCP 桥，可让 Claude Code、Codex、Cursor 等客户端共享项目记忆，支持 `--read-only`。
- 新增可移植导出/导入命令与 `meta-memory/v2` JSON 格式。
- 加强写入安全：补充私钥、Bearer 令牌、npm/glpat 令牌检测；跨进程锁超时不再抢占活跃锁。
- 精简公开文档，补充版本策略、MCP 用法与隐私说明。