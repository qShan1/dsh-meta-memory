# 更新记录

本项目采用里程碑式版本管理：只在有明确发布内容时更新版本号，不为每个小修复单独递增。

## 未发布（开发中）

- 存储内核改为多文件 Markdown：根 `PROJECT_MEMORY.md` 保留入口与「接手」区，主题写入 `.projectmemory/<标题>-<短哈希>.md`；旧单文件兼容读取，首次写入自动迁移，迁移失败不改原数据。
- 写入路径加入跨进程锁、临时文件原子替换、幂等 upsert、失败回滚与写后增量快照刷新。
- 检索加入进程内派生中文二元组倒排索引、查询结果缓存与延迟摘要；健康度按快照缓存；索引可随时重建、不落盘。
- 抽出 `engine/actions.js` 统一工具与 MCP 的实现；面板新增 `layout`、`shardDir` 与条目来源文件展示；显示名与工具接口保持不变。
- 新增迁移、跨文件一致性、并发写、失败回滚、边界/敏感信息测试与可复现基准脚本；版本号仍为 1.0.0。

## 1.0.0

首个公开版本。

- 包名统一为 `dsh-meta-memory`，工具统一为 `meta_memory_search`、`meta_memory_read`、`meta_memory_health`、`meta_memory_update`。
- 新增零依赖 stdio MCP 桥，可让 Claude Code、Codex、Cursor 等客户端共享项目记忆，支持 `--read-only`。
- 新增可移植导出/导入命令与 `meta-memory/v2` JSON 格式。
- 加强写入安全：补充私钥、Bearer 令牌、npm/glpat 令牌检测；跨进程锁超时不再抢占活跃锁。
- 精简公开文档，补充版本策略、MCP 用法与隐私说明。