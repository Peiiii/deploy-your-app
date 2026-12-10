# D1 扫描预算修复

合同：[D1-20261210](../work/2026-12-10-d1-usage/acceptance-contract.md)。保留现有 Worker / D1 / Cron，不引入新存储、套餐或队列。

## 根因和选择

生产 EXPLAIN 与 rows_read 证明：按 provider ID 查询部署记录、空待部署队列、空待删存储队列、空时间戳修复、过期推荐记录都扫描全历史。每个冷 isolate 的 schema 初始化也会重跑全项目修复。每日720次cron把推荐目录重建、无效推荐清理、语言及翻译补漏放大；这些都不是活跃用户数。

沿既有 migration 与 runtime schema bootstrap 加匹配索引。provider按provider_id/started排序，pending及storage使用仅待办行的partial index，旧时间戳修复用同谓词partial index，保留legacy修复但空集合不扫描全表。清理按created/expiry索引；目录按原过滤与原排序表达式索引，不改变NULL/公开/删除语义。生产证明旧复合索引会诱导优化器继续扫描约3000行，ANALYZE也未改变选择；因此最新排序明确INDEXED BY对应partial index，bootstrap保证索引先存在。按指定ID读取和包含删除行的通用调用不强制目录索引；热度排序仍保留原计划。

原2分钟触发、部署补偿/积分/通知保持。目录推荐及历史语言/翻译补漏按scheduledTime每30分钟，推荐保留期清理及临时源R2清理每日03:00 UTC。新目录相关补漏最多等待30分钟，原手工管理入口保持。选择分离节奏而非整体降低cron，避免延迟发布故障恢复与用户通知。固定扫描最多从720降48次，推荐保留清理由720降1；实际收益用同条件rows_read和后续统计区分实测/估算。

## 验证与Review

迁移只增加索引、不删除业务行；建索引有一次性读写，先SQLite回归与查询计划，再生产应用、同SQL同参数测量。对0待办和多行命中验证结果、顺序、LIMIT、NULL、旧数据修复及二次执行幂等。scheduler实跑普通/半小时/每日边界，验证实时职责不降频。运行原发布恢复与通知回归、API类型检查及diff-only Review。生产只发布gemigo-api，不修改Secrets/其它Worker。

方案Review：已按用户原目标检查来源归因与修复分离；全cron降频会破坏实时恢复，已排除；partial谓词与原SQL一致，待SQLite/生产证明。无新抽象、无平行状态owner。plan=not-required（单批交付），design-review=passed；告警确切计费项仍待原文/账单权限，不据此停止已确认浪费的修复。
