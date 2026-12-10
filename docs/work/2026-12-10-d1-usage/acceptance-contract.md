# D1 用量排查与修复

- contract-id: D1-20261210；parent-goal: 定位账号 D1 消耗，消除确认的无效扫描并上线验证。
- 来源：2026-12-10 用户“D1 的免费额度又超标了……看一下谁在消耗……赶紧解决”。用户已确认 Cloudflare，具体告警计费项待原文；不可把读取最多等同于告警已归因。
- flow=bugfix；risk=L4；scope-revision=1；retrospective_state=completed。
- 授权：沿本仓库 AGENTS 的全托管 origin/master 与生产发布合同；保留无关 WIP，不购买套餐，不删除业务数据。

| ID | Required | Status | 验收与证据 |
| --- | --- | --- | --- |
| D1-01 | true | passed | GraphQL 分库/日期统计及 top SQL：12-09 UTC GemiGo 24,587,561 行，约98.5%；最近30天读取567,432,210，内容库写入6,555,760；这不是已核对的账单周期。告警原文与订阅接口权限缺失，具体告警尚待核对。 |
| D1-02 | true | passed | 同一生产数据、相同空结果查询：provider 2867、pending 2866、storage 1821、backfill 1820、过期调用2156行；修后各至多5行，命中索引；有匹配数据时结果保持。 |
| D1-03 | true | passed | 原两分钟部署补偿、积分和通知保持；推荐索引/语言/翻译30分钟，推荐保留期清理每日03:00 UTC；无数据维护不得反复扫描全历史。 |
| D1-04 | true | passed | API 类型检查、SQL回归、发布恢复与通知回归通过；生产迁移及Worker部署成功，公共入口正常；精确提交推送并核主目录master与远端一致。 |

| D1-05 | true | blocked | 具体告警计费项与周期：需用户告警原文或可读账单权限；订阅API403、浏览器不可用，已发起最小信息请求。部署另证实账号API施加Workers Free的5个cron限制，但不能据此猜测本次D1告警项。修复可独立交付，此项不以热点SQL成功冒充通过。 |

设计：[修复设计](../../designs/2026-12-10-d1-scan-budget.design.md)。实际证据与交付状态归同目录 [status.md](status.md)；不承诺历史额度被返还，也不以短时观测保证未来任意流量不超额。
