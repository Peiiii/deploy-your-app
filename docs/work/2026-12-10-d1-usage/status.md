# D1 消耗调查与修复状态

开始：2026-12-10 12:13 Asia/Shanghai（首次核时）。原始请求、权限、未决项见[验收合同](acceptance-contract.md)；方案见[设计](../../designs/2026-12-10-d1-scan-budget.design.md)。

## 2026-12-12 18:18 账号复核与整日验收进程

源进程仍为inactive/disabled/MainPID=0，SSH与TLS入口active/enabled。18:11账号D1读取1611373、写37216；DO读取4780091、写216、请求32735、duration138.64 GB-s；Workers53454。最新完整分钟18:06–18:10没有Relay调用；18:05的1次手动state验收保持正常，不把它冒充异常轮询。GraphQL报告GemiGo D1修前17:00–17:30读取156504行，修后17:32至约18:07读取44510行；窗口长度不同，分别保留原量，不用虚拟全天外推替代生产结果。

当前D1共10库，合计154861568字节，最大86990848字节，均低于免费存储容量；数量恰好达到10库上限，此修复复用原DB，未新建库。广场热度排序、搜索和Games分类真实HTTP均另行验收。

后台取证修复：Cloudflare token实际已于18:07成功轮换，但whoami随后查账号超时，旧helper把后续超时误当作refresh失败。原helper现串行轮换、检查文件内新token、在轮换成功后停止多余账号查询；并发刷新和“成功轮换/后续查询挂住”的隔离回放通过，鲜读API已恢复；不运行login或扩权限。

当前目标内启动一个有截止的只读验收进程，工具session40141、PID64519均已确认live；每15分钟取账号完整日额，发生高增长/超额/查询失败即输出证据。完整UTC12-12数据最早12-13 08:15北京时间验收，并回查重置后的当天、源暂停状态和首页/API。此为当前目标的真实执行进程，没有创建新cron或收费服务；进程/机器若停止，不能称仍在监控。接续必须先poll同一工具handle或核实际PID/命令，不能仅凭JSON/锁文件认定存活或重启。结果归原机器证据，未到窗口前WG-03与父目标继续observing/active。

## 2026-12-12 18:03 最新结果：异常源物理停止，免费套餐保持

此次不再停在前端降频或单个SQL测试。18:01已取得VPS源进程、Cloudflare完整分钟、生产功能和长期SSH接入的交叉证据；父目标保持active，完整UTC日真实额度仍observing。[机器证据](2026-12-12-repeat-exhaustion-evidence.json)拥有当前读数与版本。

- 剩余20次/分钟旧Node链已确定为VPS专用DeepSeek。服务Restart=always、10秒重试，累计重启230652次。17:55实际stop+disable，MainPID=0；磁盘暂停标记+systemd启动条件实测挡住误启动。原凭据、会话及其它服务保留。17:55、17:56、17:57完整分钟Relay请求与Workspace/Accounts读取均0；54秒tail样本无事件，以GraphQL与进程状态交叉核验。最初每分钟约10000行的放大源已经停止。
- 长期管理链已建立专用公钥主/备用两条SSH路径，独立新握手和退出重连通过，服务已核对开机自启，日常管理不依赖云控制台/OAuth。私钥和密码不进入本仓库。浏览器前台占用已停止，无干扰工具选择规则已在个人知识库全局入口落地并实际重载；接续靠后台SSH完成，没有为清理继续抢窗口。
- 缩略图就绪检查复用已上线：只缓存真实200，512 URL上限、同请求单飞、session键v2；优化图跟随86400秒寿命，旧PNG和旧服务保守60秒；202占位图与错误不缓存。生产Pages 01081d2e首页JS逐字节对应新构建。
- 四份既有公开Tailwind/字体/favicon固定资源已从原URL静态直出。复用现有gemigo-docs，保留95份原Docs资产；只新增3条精确资源路由，无Worker业务bindings、新公共桶或新Worker。GET/HEAD/ETag304、字节、headers、未知路径404、其它租户隔离、apex跳转与既有应用全部线上验证通过。R2网关发布后3条资源路由仍在，未触碰业务对象权限。
- 继续排出D1公开广场热点：修前半小时默认COUNT读取68770行、语言目录53494行、语言COUNT21180行。原queryExplorePage沿同一D1缓存公共总数和语言名，5分钟、128条上限、冷重启复用；项目可见性/语言/筛选条件真实变更通过同事务trigger失效，聚合与写缓存原子执行。项目分页、作者与认证不缓存。真实D1测试1200项目、20次切页无重复聚合，隐藏/删除/语言变化即时刷新；生产相同缓存命中语句只读1行。0011迁移及API 1a9f245b已上线100%，原2分钟cron保持；CLI更新不变schedule报10072后以部署/调度API回查确认，没有购买套餐或删除其它cron。

17:58日总量：D1读取1587262、写37053；DO读取4779975/5000000、写215；Workers53257/100000。剩余DO220025行、Workers46743次。旧已用量无法退回，因此仪表盘DO仍约95.6%；此刻应验收分钟增速和剩余预算。首页、项目列表、广场及语言筛选均200，广场返回12项、公开总数1475；完整列表50项、total1807（随真实项目变更会变化）。

适用build/typecheck、全仓check、公开静态文件真实HTTP回归、缩略图、D1预算/scheduler、推荐隐私与项目创建/更新回归均通过，源码已普通推送master，跨项目提交和最终fresh fetch继续核对。完整UTC日新数据尚未产生，本轮源修复与短期余量成立不等于未来全天流量保证；不把这些局部passed静默改成父目标completed。

## 2026-12-12 16:35 再次近限额：目标 active，线上已止住主要读取放大

用户明确要求“限额又要超了，根本没解决……立即解决……设定目标”。目标已在当前聊天建立且保持active：免费套餐内停止异常增长、修复并发布源头、恢复GemiGo，以生产实际增长率验收。不是再次把commit或局部测试当作用户目标完成。开始15:56:57 Asia/Shanghai；证据：[复发排查与修复](2026-12-12-repeat-exhaustion-evidence.json)。

15:58左右账号UTC12-12 D1读取1130162、写入35211；DO读取4669462/5000000，其中Relay Workspace4563739；Workers46276/100000。此次最紧迫的是DO读取，不是再次假定D1仍在硬封。D1内容库API元数据约87MB，GemiGo约48MB；未执行全表统计或破坏性清理。

定位到两层放大：Workspace每次GET /api/state重复读取历史通知投影；本机旧Codex/DeepSeek接收器已被服务器拒绝PUT /api/agent-service，launchd仍以KeepAlive/RunAtLoad不断重启，启动时又先读取完整state。实时tail只保留method/route/UA/状态与匿名客户端分组，不保存Authorization或消息内容。

已执行：
- 原Workspace owner保留每次鲜读凭据/权限，只缓存按actor/role/cursor隔离的派生通知字段；全局显示档案60秒单飞。通知messageFacts由指定消息的索引起步，避免扫描其它历史决策。
- 仅内存缓存不足以应对不断冷重启，进一步新增最多128行的同Workspace派生SQLite缓存，15分钟TTL，写请求开始/结束、业务保存和通知alarm均失效。真实SQLite回归：50次连续旧式轮询只读100行；重新构建Workspace实例后冷读3行；新消息与撤权即时生效。8项相关通知/状态/引导/权限回归、完整build/typecheck通过。
- 本机com.peiiii.relay.codex与com.peiiii.relay.deepseek已disable+bootout，鲜读核验均unloaded且无live-run进程。原配置与会话保留；~/.relay/live-run.ts在导入CLI/读取凭据前检查本地暂停标记，两种adapter直接执行均无联网退出。备份和恢复说明在~/.relay/repairs/2026-12-12-cloudflare-budget/；只有用户明确恢复后才启用，生产接收器暂停仍为true。

生产版本：16:05:22 a3049f66；16:10:12 4fa1fc67；最终跨重启保护7bd3d862-57fc-465b-8d8a-0f1e84f2d4e7，16:24:05全量100%生效。源代码普通推送Relay/main，最终SHA见该仓库最新交付记录。

实际分钟证据：修前Workspace每分钟9458–10582行、Accounts约217–245行；16:26、16:27、16:28、16:29已出现Workspace30行/分钟、Accounts35行/分钟（完整窗口）。这是线上实际数，不是假时钟外推。旧已用量不会返还，DO仪表盘仍约95.5%；要看增速和剩余额度，不能要求数字立即降低。

GemiGo首页和/api/v1/projects均实测200，列表50项、total1805；Relay静态首页200。此次未升级付费、未删除业务数据、未恢复接收器。

尚在验收：仍有约20次/分钟的旧Node请求，其中暂停服务PUT为403；主机未确定，当前可用Windows入口离线，nextclaw-vps原SSH鉴权拒绝；另一个可连VPS是不同主机，其HEG relay无关联，未停止。服务端跨重启保护已把这类读取成本压低，但不声称物理进程已全停。16:34鲜读日总量：D1读取1257523、写入35721；DO读取4775175、写入184；Workers50305。DO剩224825行，Workers剩49695次；16:29–16:32完整分钟Workspace30/30/30/36行、Accounts35/28/35/42行，异常高速增长已经停止，旧日额占用不会返还。当前目标保持active，继续账号各产品余量与增长率检查；完整UTC日余量尚未通过，不把当前10分钟降幅冒充整日保证。

复盘与运行入口：账户事故先取GraphQL分产品日总量与分钟增量，再沿命中的原进程/查询owner修；进程快照会漏掉短命KeepAlive任务，必须同时查launchd/systemd与实际tail。远端“暂停接收”不等于客户端已停，须验证自动重启控制与冷启动成本。原总量与状态不足时不再宣布整体完成。

## 2026-12-12 01:35 最新排查与处理

用户再次报告“今天worker又超出限制了，立即排查并解决”。保持免费，不购买套餐；此次按当前UTC日、上个完整UTC日和各独立预算分开取证，不能以局部测试或某个产品降耗冒充账号总量闭环。证据：[12日账号与部署](2026-12-12-worker-budget-evidence.json)。

- 上个完整UTC日12-10：Workers请求统计103070次，其中Relay(convene-ai-collab)48304次，GemiGo R2网关35938次。当前UTC12-11截至01:17为71167次，尚没有证据说当前Workers请求已硬封；可能是上日通知或其它产品限制，已请求具体告警原文。Cloudflare Dashboard网页未登录，已用现有OAuth GraphQL读取权威数据，不改付费与鉴权。
- 当前D1读取5414451行、写入220249行，其中内容库读取5087544、写入217455，GemiGo仅读取259187。内容库的批量观察清理和截取object_key的DELETE消耗大多数预算；多组27/24次调用均无删除但每次扫约40900行。GemiGo API仍实测503/DATABASE_QUOTA_EXCEEDED。免费额度在北京时间今天12-12 08:00重置，已发生消耗不能清零，重置后完整功能尚未验证。
- 上次股票DO优化实测保住：12-11 StockStation写入1783行，不是此次主要来源。DO读取总量5074282，其中Relay Workspace4951236，伴随7634次Workspace异常请求；不能只看写入优化成功。

### 已上线：Relay请求调度

沿原WorkspaceStore/React App修复：活跃4秒，60秒无交互后每分钟；隐藏停止，返回可见或恢复交互立即更新；失败8/16/32/64/120秒退避，交互不能绕过失败冷却；单飞且卸载/在途结束不复活。4组假时钟测试、完整build/typecheck、发布预检与onboarding通过。全天闲置1454次对照旧21600次（约93.3%减少），这是测试场景，不是已积累的未来整日实际用量。

源码e75d3b8、文档c6d0581已推送，主目录main与origin/main一致。生产版本c4a685d7-4df6-4fb4-89a3-8aa5927734f8于01:28:42全量生效，公网首页/JS200且JS与本地构建字节一致。服务端/鉴权/DO schema/已暂停接收器保持。既有打开页面需重载才使用新前端；已检查本机Chrome/Safari当前没有Relay页，不能替其它设备重载或宣称旧客户端已停止。

### 已上线：GemiGo CPU无效开销

网关有2549次exceededResources，全部集中在UTC12-10 02:00；当前UTC12-11未观测到同类失败，不能把历史CPU突发直接说成此次告警原因。审查发现HEAD及匹配ETag的304原来先读取/解析完整HTML再丢弃，已提前返回。源eebf379推送，生产7ffcbd39-36a2-4d7e-97ba-ef60b6bd40a8于01:31:33全量上线。缓存/租户隔离/ETag/HEAD原回归、真实Worker HTML重写与定向lint通过；生产应用HEAD200，未改源文件或CSP。

### 2026-12-12 14:10 内容库清理已推送并同步主目录

原owner `ai-content-studio/apps/content-workbench/cloud/mirror-retention.ts`：删除帖子chunk改为PK前缀范围+固定后缀长度，不再substr全表扫描；同cutoff/generation只清一次，帖子最多50项、旧generation最多500行；观察清理最多500行/日期并保留历史最新，重复调用LIMIT 0。测试覆盖现存数据、事务/保留边界、PK查询计划、日内重试和跨日续清，5项通过。本次没有在已超额的远端执行清理或全表计数。

用户再次明确要求推送后，已完成安全隔离、最小接入与普通推送：`Peiiii/ai-content-studio` 的 `origin/main` 提交 `1fee4556555a9568f15bde6b0ef7e32b4ff4c218`。本次4文件包含清理owner、同步调用和两份相关测试；移除同步末尾无界旧generation删除，改由有预算的清理路径承担。主目录实际检出main，fresh fetch后与origin/main为0/0，并在主目录通过17项同步/清理/增量测试与cloud类型检查。此源码是本地同步执行器，未为Git推送触发额外D1全量同步或清理。

原739项tracked WIP、31557个未跟踪文件及原暂存状态，已完整恢复至本机 `/Users/peiwang/.codex/worktrees/content-wip-backup/ai-content-studio`（分支 `codex/preserve-content-wip-20261212`）；原本地2提交也由该分支保留。暂存树与备份一致、31557个未跟踪blob逐一SHA1核验通过；6个已暂存删除又在工作树重建的文件同时保留。原始快照stash为 `e517990a47fafa62224657cb7239ac41a413586b`，未删除。与新主线同路径的270个未跟踪文件另留在主目录`.local/repairs/2026-12-12-worker-budget/pre-integration-collisions/`。原只读数据目录权限已恢复；未把未经审查的旧WIP重放覆盖231余个新主线提交。

本次纠正：大量WIP与主线分叉要求先保全、隔离并完成最小依赖接入，不能直接作为授权提交推送的终点。此处保留原备份路径与校验证据，后续原工作从恢复工作区接续；不要删除stash或备份，直至原WIP完成审查整合。

机制复盘：原查询/调度owner加入真正的预算约束，验收同时看账号分产品UTC总量与实际使用场景。`pending-real-use`：完整UTC日实际用量与08:00重置后功能仍待真实复验；没有创建或假装后台监控，没有新增付款。GemiGo首页/Relay静态首页当前200，不能因此称依赖已停服数据库的全部功能恢复。

## 2026-12-10 16:12 状态（覆盖早先未决告警项）

用户追加Durable Objects超限与gemigo.io故障，并明确选择保持免费、数据库等待2026-12-11 08:00 Asia/Shanghai重置。未购买套餐。当前证据：[DO与可用性验证](do-and-outage-evidence.json)。

### gemigo.io

15:59现场首页503，广场API500，错误明确为D1免费日读取额度耗尽；匿名me接口200。这是数据库硬限导致页面SSR一并失败。12:25的具体SQL降耗仍有效，但历史消耗不退还，且同账号其它数据库共享额度；早先热点优化不能证明全天容量足够。

修复首页在目录数据不可用时仍交付现有静态产品内容与客户端，保留动态目录/个人页的503以避免伪造内容。D1额度错误统一503、DATABASE_QUOTA_EXCEEDED、Retry-After、no-store与真实UTC重置时间，不对外返回内部stack。Pages production `74db6e05-76f5-4075-ae24-aedfbc871ecb`于16:10:55生效；16:11首页200/约1.2秒，含实际JS模块。API版本`2c91423f-c1c2-45c7-a433-00f4a635b57d`已100%上线，广场实际返回503及retryAt=2026-12-11T00:00:00Z。数据库功能仍不可用，重置后未验收，不能称整站完全恢复。

修后完整前端构建、真实Pages运行时SEO测试（包括目录故障首页200/脚本可加载/无虚构作品/目录503）、quota响应测试、全仓pnpm check与test:d1-budget通过。源码e98695d已推送；gh-pages发布触发真实Production，不以master preview为上线证据。

12:30–16:09分库分析显示：内容库797512行、GemiGo652310行。内容库主要是几次对约99425行repository_objects做GROUP BY/字节统计的全表诊断，非正常帖子分页请求。没有重复执行这些诊断；其主目录有大量并发WIP和分叉，本次未覆盖或提交该仓库的他人改动。后续现场排查优先Cloudflare分析接口，不用全表统计消耗即将耗尽的日额。

### Durable Objects

12-09 UTC，stock-timing-lab的StockStation写入195996行，占观测全账号写入约99.5%；GemiGo为989行。免费日写入额度100000行：[官方价格](https://developers.cloudflare.com/durable-objects/platform/pricing/)。请求量较大的另一个来源为Relay(convene-ai-collab)的Workspace/Accounts合计92206次，接近100000/日免费请求额，但没有证据把本次写入超额归给它；本次未擅自降低其聊天刷新频率。

股票研究站原来每次分页/行情checkpoint删除整个JSON的30K字符块再全量插入。已改为256K字符块（最坏UTF-8小于1MiB）、仅变化块UPSERT，删除超出新长度的尾块，保留原表/旧格式读取与事务原子性。24项测试通过，包括旧块迁移、大文档Unicode、崩溃回滚、短文档尾块清理、分批重启恢复；更保守的非均匀4MiB文档每轮全量变化、20个检查点基准，5600次旧行变更降至340次（减少93.9%），未变文档写入0行。该数字是本地SQLite代表性基准，不是已观察到未来整天的账单降幅。

16:08:49生产StockStation版本`3be5edf4-cffd-4ec4-a550-d6f05cecb2ec`全量生效，回读源码三项检查通过，原`20 8 * * *`cron保留。wrangler在已上传生效后重复写cron被免费5触发器上限拒绝，独立部署/日程API核验无丢失。源码和专项测试位于探索项目stock-timing-lab；其原来没有Git仓库，本次未擅自创建远端。未删除股票快照或研究数据。本机直连workers.dev公开状态URL超时，因此没有把该URL当成生产运行健康证明；部署版本、源码与原日程已独立核对。

复盘：按真实错误撤销“热点优化等于整日可用”的推断；原API runbook补充共享预算和免费硬限的验证边界，原股票README补充持久化预算与恢复方法。不创建付费订阅或虚假后台监控。

## 早先调查：谁在消耗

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
