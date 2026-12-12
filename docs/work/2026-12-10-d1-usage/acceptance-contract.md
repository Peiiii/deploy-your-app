# GemiGo 免费预算修复验收

contract-id=D1-20261210；flow=bugfix；scope-revision=5（新增生产扫描流量返工，原目标与免费边界保持）。免费套餐边界保持，保护并发WIP，适用发布后精确提交普通推送origin/master。

| ID | Required | Status | 证据 |
| --- | --- | --- | --- |
| D1-01 | true | passed | GemiGo生产查询与维护周期的消耗归因；全账号原始归因保留私有证据。 |
| D1-02 | true | passed | 同生产条件查询扫描减少、NULL/旧数据与结果保持；production-query-evidence.json。 |
| D1-03 | true | passed | 两分钟恢复/通知保持，目录及保留清理采用有界维护计划；真实scheduler回归。 |
| D1-04 | true | passed | API类型/SQL/发布恢复/通知检查、迁移部署、精确提交推送与主目录同步。 |
| D1-05 | true | passed | 生产曾确认免费日额度错误；免费边界与明确quota协议保持。 |
| D1-06 | true | passed | 首页静态可用、额度错误API返回明确状态，当前首页/项目API实测200。 |
| DO-01 | true | passed | 关联项目的写入放大修复保留在其原owner；跨项目原始证据由私有运维记录持有。 |
| WG-01 | true | passed | 缩略图真实200就绪复用、TTL/版本/错误/202回归。 |
| WG-02 | true | passed | 生产Pages采用v2构建，JS与本地字节一致。 |
| WG-03 | true | observing | 全账号来源、进程停止及短期增速已实核；完整UTC日余量仍须验收，不因公开证据投影而关闭或缩小。完整原合同和实时接续由私有运维记录保存。 |
| WG-04 | true | passed | 原公共运行时URL静态直出、95份Docs保留、4文件HTTP/headers/隔离验证通过。 |
| WG-05 | true | passed | 公共Explore聚合缓存、有界存储、同事务失效、生产1行命中及原业务回归。 |
| WG-06 | true | passed | 地址候选索引seek、完整推荐特征的有界分片和同事务失效；真实D1/HTTP/并发/隔离回归，0012及333433f7生产100%，行数实测与原维护周期通过。 |

| WG-07 | true | observing | 大页面投影已生产发布；实际首读/两条回退路径CPU6/7/4 ms、200、字节一致，保留业务注入/隔离/更新。后续增长继续核验；边缘权限403，未部署计量前防刷。 |

设计：[D1扫描预算](../../designs/2026-12-10-d1-scan-budget.design.md)。公开结果：[status.md](status.md)；机器投影：[2026-12-12-repeat-exhaustion-evidence.json](2026-12-12-repeat-exhaustion-evidence.json)。原完整账号合同未删除，私有保存不等于降低验收标准；本项目局部passed不能关闭父目标。

## WG-07 网关扫描与大页面投影（2026-12-12 20:50）

生产扫描在同一已发布应用的多个端口与不相干路径触发约2.9 MB首页的SPA回退，整页HTMLRewriter重复执行，集中出现资源超限。原始域名/请求源、分钟CPU与账号总量只保存在私有事故owner。

设计与Review：沿原readSiteObject提供实际对象key与R2字节数；超过原字体变换上限的HTML本来不进行字体改写，其余运行时注入只依赖origin/源对象/既有运行时ETag，故可按这些键复用完整派生响应，所有SPA路径共享。沿原Cache API、原release/legacy TTL与部署指针，不新增存储服务或公开客户文件。原HTML/统计/图标/Tailwind均保持；新部署、回滚、租户隔离、no-store和验证器回归必须通过。冷缓存仍有一次原变换成本，不宣称屏蔽所有CPU风险。

本地真实3 MiB Worker验证完整注入与多路径相同字节、源对象不变；调用计数证明首次1次变换、其它路径0次，指针/旧版五秒失效与租户隔离通过。原runtime/fonts、全仓check与独立gateway严格类型检查通过；实现Review无未关闭finding。生产部署与重放尚待执行。

两套既有凭据的边缘规则读取均被拒绝；GitHub只读检查48975633733确认zone读取成功、rulesets HTTP403/10000，不代表已开启WAF。隐藏后台管理入口不可用，未改走前台或扩大权限。扫描流量于修复发布前已自然回落，不能把该回落归因于此修复。

20:52首个生产版本4b1cc42b全量生效；原三条扫描/SPA路径均200并命中派生缓存，真实tail CPU分别5/8/2 ms、无异常。首个根请求在原R2缓存HIT时成功建立投影，确认现存缓存能读到字节数。生产对象未暴露ETag，因此把运行时policy独立加入投影key，不能仅依赖可空的ETag承载失效；新增无ETag+实际运行时变更回归，已通过。此补充与原大小/路径/字体/隔离回归和独立严格类型检查通过，无未关闭实现finding；待补充版本发布复核。边缘写权限缺口仍独立保留，不以CPU下降冒充拦截请求。

21:02补充生产版本6e0fff3f 100%生效，源码42c4850已普通推送且主目录master与origin/master一致。最终真实tail捕获首读6ms、命中7/4ms，三次200；/.env为404/1ms，无资源异常。对应HTTP三条路径字节一致、统计/图标保留，主站与两个列表入口200。详细本项目白名单证据见2026-12-12-large-html-budget-evidence.json；账号窗口仍私有。后台浏览器只有不可达的IAB入口，没有Chrome后台连接，未使用原生应用读取或前台降级；边缘能力缺口如实保留。

后续真实Cloudflare窗口已观测新版本104次调用、0异常/0资源超限，成功调用CPU P50=2.246ms、P99=9.25ms；该窗口不同于完整UTC日，WG-03仍observing，未把自然流量回落归因于代码或声称WAF已部署。
