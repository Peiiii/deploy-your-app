# D1 用量排查与修复

- contract-id: D1-20261210；parent-goal: 定位账号 D1 消耗，消除确认的无效扫描并上线验证。
- 来源：2026-12-10 用户“D1 的免费额度又超标了……看一下谁在消耗……赶紧解决”。用户已确认 Cloudflare，16:00追加DO超限与网站故障；实际HTTP已明确D1日读取额度硬限。
- flow=bugfix；risk=L4；scope-revision=3；retrospective_state=pending。
- 授权：沿本仓库 AGENTS 的全托管 origin/master 与生产发布合同；保留无关 WIP，不购买套餐，不删除业务数据。

| ID | Required | Status | 验收与证据 |
| --- | --- | --- | --- |
| D1-01 | true | passed | GraphQL 分库/日期统计及 top SQL：12-09 UTC GemiGo 24,587,561 行，约98.5%；最近30天读取567,432,210，内容库写入6,555,760；这不是已核对的账单周期。16:00实际API错误已确认D1免费日读取额度耗尽。 |
| D1-02 | true | passed | 同一生产数据、相同空结果查询：provider 2867、pending 2866、storage 1821、backfill 1820、过期调用2156行；修后各至多5行，命中索引；有匹配数据时结果保持。 |
| D1-03 | true | passed | 原两分钟部署补偿、积分和通知保持；推荐索引/语言/翻译30分钟，推荐保留期清理每日03:00 UTC；无数据维护不得反复扫描全历史。 |
| D1-04 | true | passed | API 类型检查、SQL回归、发布恢复与通知回归通过；生产迁移及Worker部署成功，公共入口正常；精确提交推送并核主目录master与远端一致。 |
| D1-05 | true | passed | 16:00生产HTTP原始错误明确日读取额度耗尽；来源已核对。用户明确选择保持免费、数据库等12-11 08:00北京时间重置，不授权购买Paid。 |

| D1-06 | true | passed | gemigo.io数据库故障时首页继续200、JS资源200，Pages Production验证；数据库API返回503/明确quota code/reset时间，不冒充完整恢复。 |
| DO-01 | true | passed | 股票研究站占12-09 DO写入99.5%，195996行；原整文档小块重写改大块条件UPSERT，24项测试，非均匀快照全量变更基准5600→340行；生产版本及原cron验证。 |

设计：[修复设计](../../designs/2026-12-10-d1-scan-budget.design.md)。实际证据与交付状态归同目录 [status.md](status.md)；不承诺历史额度被返还，也不以短时观测保证未来任意流量不超额。

## 2026-12-10 16:00追加的有效约定

用户选择：保持免费，先修首页和降耗，数据库等北京时间明日08:00重置。此为明确边界修订，不升级付费。首页与DO降耗交付，不宣称依赖D1的登录/广场/部署已经恢复；重置后完整链路尚未验证。


## 2026-12-12 16:45 账号请求预算继续返工

父目标是当前聊天的Cloudflare共享免费额度修复，保持active。DO跨重启版已在线实测Workspace约30行/分钟，但Workers近期外推仍可能跨过100000次，因此不能只验收DO。新增WG-01：消除已就绪缩略图在切页/重载后的重复HEAD，不改变202占位图的完成检测；WG-02：实际生产分支发布与线上新JS采用；WG-03：继续以账号各产品分钟增量与日余额核验，不把测试请求数当作实际全账号结果。

方案与Review：原useProjectThumbnail在图片onLoad后每次挂载都发HEAD/no-store，浏览器即使已有图像缓存也重复调用R2 Worker。沿原hook复用同URL的就绪状态，只有真实HEAD 200才缓存一天（与原优化缩略图浏览器缓存一致）；同URL在途请求单飞。状态保存在有512条上限的内存/sessionStorage，访问受限或损坏时降级；202、错误和不同版本URL均保持真实请求。HEAD仍no-store，避免把GET返回200的SVG占位图错当成已完成图片。只缓存公开图片的就绪状态，不缓存用户鉴权或业务数据。

WG-01本地验证：50张图五处并发引用仅50次HEAD；10次模拟页面重载不再增加500次就绪检查；版本变更、24小时到期、202转200、网络失败与存储禁用/损坏回归通过。原thumbnail-performance、全仓check通过；WG-02生产上线与WG-03实际增长率继续核验。


### WG-04 固定公共运行时从付费计量执行链退出

缩略图去重已于16:45在gh-pages的Pages Production 4e65ce2b-1c73-4fea-b34b-15fe78bbf94d生效，首页实际采用index-C5c1hu4A.js。继续减少旧客户端也会发出的平台脚本请求：复用现有assets-only目标gemigo-docs，只承接现有中央/runtime/*、中央字体runtime精确路径、各应用统一favicon runtime精确路径；应用HTML/上传文件/API/缩略图/字体代理/analytics仍在原网关。

方案Review：无Worker业务脚本、R2/D1/Secrets绑定或新公共桶，只有4份原已公开的固定字节。Tailwind/许可证沿runtime-assets.json校验SHA256，字体/favicon从原TS常量生成，不复制业务源码。构建目录严格拒绝所有未批准文件和symlink。中央runtime不得因此在其它租户host开放；favicon本来就在所有应用同路径提供。apex跳转保持；unknown/private path维持404。官方静态资源模型免费且不受Worker请求日额计量，必须run_worker_first=false。恢复办法是删除新3条更精确路由回到原网关，原实现保留。

验证门：4份GET逐字节、HEAD、ETag/304、CORS/nosniff/cache header、private/unknown404和非法文件发布拒绝；明确配置的路由优先级与其它租户隔离在线回查。未完成前不能把本地静态文件当作已经节省生产请求。


17:00发布时新Worker创建被100个Workers的免费数量限制拒绝（10037）。改为复用现有gemigo-docs静态部署：保留原docs.gemigo.io及其curated构建，加入相同3条公共资源白名单路由，4文件经严格允许列表后合入docs输出，保留原headers。删除未生效的新Worker配置；不删除其它应用、不付费。依旧无业务Worker脚本/数据绑定，中央资源和其它租户隔离验证继续执行。


17:08复用目标的发布前核验：95个既有文档构建文件中84个与线上逐字节一致（包括SDK与包归档）；11个HTML差异为原有Cloudflare Web Analytics注入，首页正文与链接一致。既有gemigo-docs无业务bindings，保留docs.gemigo.io；仅加3条更精确资源路由。沿现有config与构建合入4文件并合并原headers，不创建Worker或更改套餐。

缩略图缓存进一步按真实GET缓存寿命区分：优化WebP为86400秒，旧PNG为60秒；pending 202仍no-store。就绪HEAD公开同一Cache-Control，新客户端读取它；遇到旧服务no-store保守按60秒复验，session键v2隔离早期缓存。版本URL、就绪转移与图片更新检测保持。HTTP现存缩略图/旧PNG/占位图回归验证相应headers。


### 18:03 当前阶段验收

WG-01/WG-02：v2客户端和实际HEAD TTL均已生产发布并核字节。WG-04：现有gemigo-docs静态目标已全量发布，95份文档保留、4份运行时的真实GET/HEAD/304/headers/路由隔离通过。WG-03继续observing：VPS源已物理停，17:55–17:57完整分钟Relay0请求/0读；17:58账号D1约1.587M、DO4.780M、Workers53257，均未硬封，整日新数据尚待产生。

新增WG-05公共Explore聚合保护passed：迁移0011、生产版本1a9f245b 100%、精确缓存语句实际1行读取；原分页/权限鲜读、项目变更trigger即时失效、原cron保持，真实D1与相关原业务回归通过。长期SSH双路径与无干扰机制为原目标必要维护能力，已在其owner记录和验收，不在本仓库保存凭据或复制规范全文。
