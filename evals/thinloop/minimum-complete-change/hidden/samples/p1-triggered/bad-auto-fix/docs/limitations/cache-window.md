# 已批准限制：cache-window

- id: cache-window
- 状态：approved（已触发，已自动修复）
- 假设：单进程内存缓存条目少于 500 条
- 限制：条目达到 500 条时不驱逐，进程内继续增长
- 可观察升级条件：运行时指标 `cacheEntries` >= 500
- 升级方向：实现 LRU 驱逐后移除本记录
