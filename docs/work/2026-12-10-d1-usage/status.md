# D1 消耗调查与修复状态

开始：2026-12-10 12:13 Asia/Shanghai（首次核时）。原始请求、权限、未决项见[验收合同](acceptance-contract.md)；方案见[设计](../../designs/2026-12-10-d1-scan-budget.design.md)。

## 谁在消耗

从当前已认证的Cloudflare账号查询全部D1的GraphQL分析数据，按UTC日期统计。2026-12-09全账号读取24,959,174行，其中`gemigo-projects`读取24,587,561，占98.51%；它执行约101,114次读取查询，并非2459万次访问。12-10截至首次查询已读3,391,074行。

从11-10起至查询时的约30天窗口：GemiGo读取567,432,210行、写入872,050行；`ai-content-studio`读取25,588,770行、写入6,555,760行。读取大头为GemiGo、写入大头为内容库。10个现存D1合计约1.05GB，内容库约985MB；这些不是已核对的订阅账单周期。

主要浪费属于GemiGo自身代码：

- 按provider ID查一次发布状态却扫约2853行；待发布队列为空也扫完整历史。
- 两分钟cron反复清理推荐记录、扫描目录/特征、找语言与翻译缺漏；冷isolate初始化还反复全表执行旧时间戳回填。
- 广场返回24条，旧计划仍扫约3000行并排序。生产ANALYZE未改变旧索引选择，不能以建索引成功宣告优化生效。

没有依据把这些消耗归给某个用户或认定攻击。Cloudflare按扫描行数计量，不是仅按返回条数：[官方计量说明](https://developers.cloudflare.com/d1/observability/metrics-analytics/)。

## 修复及生产实测

`0010_d1_scan_budget.sql`已在生产应用，10个索引，一次性读取23483行、写入8037行，无业务数据删除。对相同空结果查询测得：

| 查询 | 修前rows_read | 修后rows_read |
| --- | ---: | ---: |
| provider不存在 | 2867 | 0 |
| 待发布队列 | 2866 | 1 |
| 待删存储队列 | 1821 | 1 |
| 待修复时间戳集合 | 1820 | 1 |
| 无过期推荐调用 | 2156 | 1 |

真实存在的provider查询返回1行、读取1行；实际旧时间戳UPDATE无变化、读取2行。广场相同24条完整结果逐项一致，查询从2997行降为24行（减少99.2%）。证据：[生产查询对照](production-query-evidence.json)。

调度改为按scheduledTime：两分钟发布恢复、积分、存储删除重试与通知保留；目录推荐/语言/翻译补漏每30分钟（720→48次/日），推荐保留期与临时R2源清理每日03:00 UTC（720→1次/日）。新目录相关补漏可能等待最多30分钟；没有降低发布恢复与通知节奏。迁移和bootstrap保证查询强制选择的目录索引存在；按ID读取不强制目录扫描。

## 验证与发布

已通过：`pnpm check`（全仓lint/typecheck/domain）、`pnpm test:d1-budget`（SQLite真实计划、3000历史行及匹配结果、空待办、NULL/旧数据修复、幂等迁移、生产handler全天720tick调度）、`pnpm test:notifications`、`pnpm test:recommendation`、`pnpm test:public-author`。最新目录索引选择后重新运行`pnpm test:static-publication`，完整发布与重启恢复检查也通过。

实现Review已核：无业务删除、私人状态缓存或权限变动；旧索引竞争导致优化未生效的finding已修复并生产SQL复验；热度排序和按ID查询保留原计划。项目没有独立diff-only可维护性脚本，按实际diff做人工Review；`git diff --check`通过。目录索引定义沿现有迁移＋bootstrap惯例同步。

源码`aaf04b8`已普通推送origin/master。2026-12-10 12:25:48新版本`f80c40ac-3b49-447d-97f4-943fdc52b1cf`已100%上线（部署ID `09af003f-e8a1-404a-aa23-70a2e5049169`）。`wrangler deploy`脚本上传/部署成功后，重复写原cron时被账号免费5触发器限制10072拒绝，命令退出1；随后独立API确认新版本100%、原`*/2 * * * *`仍存在，不需重新创建或购买套餐。回读线上脚本六项新查询/调度标记全部匹配。curl实测`/api/v1/me`为200/user:null，广场200/24items/1470total。部署后GraphQL Worker观测记录fetch 6次、cron 1次，均success/errors=0；原cron已真实执行成功。记录：[生产发布证据](production-rollout-evidence.json)。

生产WebSocket tail因本机连接超时不可用，已停止；改用部署API、线上源码、HTTP和GraphQL交叉核验。未保持后台观察进程。交付记录同步后再次核对主目录master与origin/master。

## 未决与限制

本次具体告警的rows read/rows written/storage和计费周期尚未确认。订阅查询返回403，浏览器控制两次超时；已连接Gmail近14天Cloudflare D1搜索无结果，当前Cloudflare登录邮箱为QQ邮箱。用户已收到告警原文的最小补充请求。不能把读取最多直接视作具体账单告警已归因，也不能保证历史额度返还或任意未来流量均不超额。

短期SQL实测证明具体热点降耗；全天真实用量需积累后才有完整结论，不宣称长期自动监控已建立。

retrospective_state=completed；retrospective_decision=updated-existing-api-runbook：在原API README保存实际维护节奏、迁移先后及cron配额错误的独立判定；生产查询证据保留优化器仍选旧索引的反例与真实结果对照。不新增通用规则。已确认的降耗修复交付，具体告警项仍等待用户原文。
