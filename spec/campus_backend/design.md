> 历史设计文档：项目已从 Supabase 迁移至 CloudBase PostgreSQL（30 张表 + auth_users），前端鉴权与数据访问统一走 txc-backend。文中 Supabase 相关内容仅作历史记录，不再代表当前实现。

# 一、需求与存量功能关系分析

**分析基线**：当前仓库为纯前端单机应用，入口 `index.html`、`admin.html`，数据层为 `js/store.js` 的 localStorage 文档库（键 `campushub_db_v1`），业务层为 `js/service.js`，页面层直接调用 `S.*` 与 `Store.*`，路由为 `js/router.js` 的同步 hash 路由。需求目标是把同一套业务规则迁移到「GitHub Pages 静态前端 + 独立后端 API + 云数据库 + 多用户共享」的运行形态。

## 1.1 需求功能与存量功能对比

### 1.1.1 已实现功能

判定口径：业务规则、页面结构与视觉规范在存量代码中已完整存在，增量改造主要是「换数据源、加服务端校验、加共享与鉴权」，不改业务语义的记为高匹配；仅在前端内存/localStorage 生效、缺少并发与服务端约束的记为部分匹配。

| 需求功能 | 存量功能 | 代码位置 | 匹配度 |
|---|---|---|---|
| 移动优先页面骨架、底部 TabBar、顶部导航 | 五页 + 后台的完整 DOM 结构与样式 | `css/style.css:2-6`、`css/pages.css`、`js/components.js:5-29` | 100% |
| 视觉规范：`#f7f6f9` 底色、白卡 16px 圆角、`#7b61ff` 主色、胶囊标签 | CSS 变量与 `.card`、`.tag`、状态标签 | `css/style.css:2-6`、`css/style.css:41-42`、`css/style.css:67`、`css/style.css:112-119` | 100% |
| hash 路由与页面切换（`#/forum` 等） | 静态路由 + `:param` 动态路由 | `js/router.js:1-46`、`js/app.js:5-68` | 100% |
| 游客浏览论坛/委托/闲置/他人主页/搜索 | 列表与详情页不强制登录 | `js/pages/forum.js:1-130`、`js/pages/commission.js:1-160`、`js/pages/goods.js:1-140`、`js/pages/mine.js:109-218` | 100% |
| 表单必填、学号 8–12 位、手机号 11 位、价格 >0 的前端校验 | `U.V`、`U.validate` | `js/utils.js:73-87` | 100% |
| 登录后回到原目标页、未登录拦截 | `requireLogin` + `after_login` | `js/app.js:9`、`js/pages/auth.js:3` | 75% |
| AI 本地规则引擎：知识库、委托推荐、文案生成、快捷指令 | 纯前端规则与 32 条知识库 | `js/ai.js:1-121`、`js/store.js:265-299` | 100% |
| 论坛发帖/详情/评论/楼中楼/点赞/收藏/举报 | 业务规则完整，计数同步维护 | `js/pages/forum.js:35-130`、`js/service.js:71-130` | 75% |
| 委托发布/接单申请/选定接单人/状态流转/评价 | 状态机与冻结/结算规则已实现 | `js/service.js:133-223`、`js/pages/commission.js:38-160` | 75% |
| 闲置发布/想要/接受预订/模拟支付/上下架/编辑价格 | 状态规则与双流水已实现 | `js/service.js:226-302`、`js/pages/goods.js:41-140` | 75% |
| 通知生成、未读计数、单条/全部已读、通知跳转 | 事件内联生成通知 | `js/service.js:6-8`、`js/service.js:305-310`、`js/components.js:37-61` | 75% |
| 钱包余额/冻结额、交易流水、订单号 | 钱包与流水结构、结算/退款/购买流水 | `js/service.js:313-316`、`js/service.js:190-203`、`js/service.js:278-297` | 75% |
| 全局搜索（帖子/委托/闲置/用户四类） | 内存四类过滤，单类截断 20 条 | `js/service.js:347-357`、`js/pages/mine.js:209-216` | 75% |
| 后台看板、内容审计、匿名追溯、用户/订单/举报/日志 | 后台六个视图完整 | `js/admin.js:4-166` | 50% |
| 种子数据与演示账号 | 8 用户、15 帖、12 委托、12 闲置等 | `js/store.js:41-308` | 50% |

### 1.1.2 需要扩展的功能

| 需求功能 | 存量功能 | 差异说明 | 扩展方向 |
|---|---|---|---|
| 注册/登录/会话/令牌刷新 | `S.Auth.login/register/current` 直接比对明文密码，localStorage 只存 `uid` | 输入输出由同步对象变为异步令牌；密码需哈希；需禁言、锁定、刷新、登出 | 改用 Supabase Auth；增加 `js/api.js` 会话层；`S.Auth.*` 保留签名改为 Promise；服务端强制身份 |
| 用户资料、实名、关注/粉丝 | `users` 内嵌 `follows/fans` 数组，`User.follow` 双向改数组 | 社交关系由内嵌数组变为关系表；学号不可改；手机号最多 3 账号；对外脱敏 | 新增 `follows` 表与 `profiles` 脱敏视图；`PATCH /api/users/me` 白名单字段；服务端校验 |
| 列表筛选/排序/分页 | 页面取全量后在内存 `filter/sortBy/paginate` | 数据量、跨用户可见性、单页上限均由服务端控制；页码/游标返回 | 列表接口增加 `page/pageSize/sort/tag/college/cat/status/kw` 参数；前端 `Components.paged` 改为增量请求 |
| 论坛计数一致性 | 帖子内 `likes/collects` 数组 + `commentCount` 冗余 | 多用户并发下数组不可扩展；需唯一约束与计数触发器 | `likes/collections` 关系表 + 唯一约束；计数由触发器或事务维护；接口返回 `likeCount/collectCount/likedByMe` |
| 委托并发与资金安全 | `acceptBid` 先读后写，余额不足时不冻结仍可接单 | 需行锁、事务、幂等、余额不足禁止选定、重复结算防护 | PostgreSQL 函数内 `SELECT ... FOR UPDATE`；钱包约束 `balance>=0`；`orderNo` 幂等键；定时过期任务 |
| 闲置并发支付 | `Goods.pay` 先读后写，无并发保护 | 同一物品只能一笔成功；预订归属校验；双流水原子 | 支付 RPC 锁物品与双方钱包；唯一流水键；失败整体回滚 |
| 通知实时性 | 页面渲染时同步读本地通知 | 多用户后需轮询未读数；通知合并与清理 | 先 30s 轮询 `/api/notifications/unread-count`；后续 Supabase Realtime/SSE |
| 图片存储 | `U.fileToBase64` 直接写入 localStorage | 体积、跨设备、CDN、类型/大小限制 | Supabase Storage 桶 + 前端压缩 WebP；`POST /api/uploads` 或直传签名 URL |
| 搜索 | 内存全表 `includes` | 数据量增长后不可用；需四类分组与分页 | SQL `ILIKE` + 索引；四类分别分页；用户搜索排除管理员并脱敏 |
| 后台统计与审计 | 前端遍历全量做统计；审计日志可被前端清空 | 统计需 SQL 聚合；日志需不可篡改、含 IP、只读 | 管理端 RPC/Edge Function 聚合；`audit_logs` 只允许插入与管理员查询 |
| AI 模型接入 | `js/ai.js` 的 `CONFIG.apiKey` 预留但为空 | 前端不得持有模型密钥；需服务端代理与超时降级 | Edge Function `/api/ai/chat`；失败回落本地 `AI.chat` |
| 委托过期 | `S.Comm.checkExpire` 仅在启动时执行 | 多实例/长期运行需定时任务；读取时惰性修正 | `pg_cron` 每分钟执行过期函数 + 详情读取时惰性判定 |
| 种子数据 | 首次加载自动写入 localStorage | 生产环境不能自动污染共享库 | 管理员专用初始化/清除接口；生产默认关闭 |

### 1.1.3 需要新增的功能或接口

按模块分组，均为存量代码中无对应实现的部分。

**A. 前端基础设施**

1. `js/config.js`：环境配置注入（API 基址、Supabase URL、anon key、环境标识），输入为部署环境，输出为 `window.CAMPUSHUB_CONFIG`，不承载任何 secret。
2. `js/api.js`：统一 HTTP 客户端。输入为方法、路径、查询、请求体、鉴权模式；输出为规范化数据或 `{code,message,requestId}`；核心逻辑包括 Bearer 注入、401 单飞刷新、指数退避重试、超时、离线判定、GET 缓存、错误码映射。
3. 会话缓存与降级横幅：输入为登录态与网络状态；输出为 `S.Auth.current()` 的同步快照、只读模式标志与顶部提示；依赖 `api.js`、`store.js`。
4. 异步路由能力：输入为可能返回 Promise 的页面处理器；输出为加载态→页面 HTML；依赖 `router.js`，保持 hash 路由不变。

**B. 服务端能力（Supabase）**

1. Auth：注册、登录、刷新、登出、密码哈希、禁言拦截、登录失败锁定、会话吊销。
2. PostgreSQL  schema 与 RLS：14 个领域对象 + 点赞/收藏/关注/留言/知识库/学院/迁移批次等辅助表。
3. 事务型 RPC：选定接单人并冻结、结算、退款、闲置支付、接受预订、评价调分、迁移导入。
4. Edge Functions：注册、登录、管理端聚合、AI 代理、上传签名、迁移入口、健康检查、CORS 白名单。
5. 定时任务：委托过期、通知 90 天清理、审计日志 180 天清理、每日备份检查。
6. 对象存储：`campus-media` 桶、类型/大小限制、公开读或签名读策略。

**C. 运维与迁移**

1. `supabase/migrations/*.sql` 与 `supabase/seed.sql`：可重复执行的库结构、RLS、函数、管理员初始化。
2. 管理员创建脚本：仅在本地或 CI 使用 service_role，产物不进入前端。
3. 旧数据迁移接口与前端导入向导：幂等、可跳过、失败可重试、本地快照保留。
4. 健康检查、结构化日志、请求 ID、监控与备份恢复演练。

## 1.2 存量功能详细分析

### 1.2.1 分层与调用链

存量调用链为：页面 `js/pages/*.js` → 业务 `S.*`（`js/service.js`）→ 存储 `Store.*`（`js/store.js`）→ `localStorage['campushub_db_v1']`。后台 `js/admin.js` 同样直接调用 `S.*` 与 `Store.*`，没有独立 API 层。

```plantuml
@startuml
skinparam componentStyle rectangle
package "浏览器" {
  [pages/*.js\n论坛/委托/闲置/我的] as Pages
  [admin.js\n后台六视图] as Admin
  [components.js\n导航/通知/AI/卡片] as Comp
  [service.js\nS.* 业务规则] as Svc
  [store.js\nStore.* 文档库] as Store
  [utils.js\nU.* 工具] as Utils
  database "localStorage\ncampushub_db_v1" as LS
}
Pages --> Svc : 同步调用
Pages --> Store : 少量直连
Admin --> Svc : 同步调用
Admin --> Store : 统计/审计直连
Comp --> Svc : 通知/AI 卡片
Comp --> Store : 帖子/商品直连
Svc --> Store : 读写
Store --> LS : JSON 整库读写
Pages --> Utils
@enduml
```

关键代码位置：

- 同步路由渲染：`js/router.js:31-43` 中 `html = m.handler(ctx)`，只接受字符串，不接受 Promise。
- 页面直接访问 Store：`js/pages/mine.js:8-9,69,113-116,144-179`、`js/pages/forum.js:14,112`、`js/pages/commission.js:85,149`、`js/pages/goods.js:130,133-134`、`js/components.js:108-110,145`、`js/admin.js:73-74,88-90,114,124,141-143,153,157,161`。
- 同步会话读取：`js/app.js:6`、`js/components.js:3`、各页面 `me()`，依赖 `S.Auth.current()` 立即返回用户对象。
- 本地会话键：`campushub_session` 仅存用户 ID；AI 会话键 `campushub_ai_<uid>`（`js/components.js:69-71`）。

### 1.2.2 数据结构与约束

存量 `Store.defaultDB()` 定义了 19 个集合：`users, posts, comments, likes, follows, collections, commissions, bids, goods, goodsWants, transactions, reviews, notifications, messages, reports, aiKnowledge, wallets, auditLogs, colleges`（`js/store.js:11-16`）。需求第 6 章定义了 14 个领域对象，二者的映射关系如下：

| 需求领域对象 | 存量集合 | 迁移结论 |
|---|---|---|
| User | `users` | 拆为 `auth.users`（凭证）+ `profiles`（资料/角色） |
| Post | `posts` | 保留，点赞/收藏数组改为关系表，计数改冗余列 |
| Comment | `comments` | 保留，`parentId` 自关联 |
| Commission | `commissions` | 保留，`timeline` 改 JSONB，状态加约束 |
| Bid | `bids` | 保留，增加组合唯一与「一单最多一个选中」 |
| Goods | `goods` | 保留，`contact` 仅交易双方可见 |
| Want | `goodsWants` | 保留，增加「一物一用户最多一个待处理」 |
| Notification | `notifications` | 保留，增加类型约束、去重键、过期时间 |
| Transaction | `transactions` | 保留，增加 `orderNo+type` 幂等唯一 |
| Review | `reviews` | 保留，增加 `commissionId+from` 唯一 |
| Report | `reports` | 保留，增加处理人与处理时间 |
| AuditLog | `auditLogs` | 保留，改为只追加、含 IP、仅管理员可读 |
| Wallet | `wallets` | 保留，增加非负约束与并发版本 |
| Session | 无（仅 `campushub_session` 存 uid） | 新增 `sessions` 元数据表，令牌由 Supabase Auth 管理 |
| 辅助 | `likes, follows, collections, messages, aiKnowledge, colleges` | 全部保留为独立表或字典表 |

存量数据的业务约束与缺口：

1. **主键为业务字符串**（`u1/p1/m1`），新库使用 UUID，必须保留 `legacy_id` 以支持迁移幂等与旧链接兼容。
2. **时间字段为毫秒数**（`createdAt/ts`），新库统一 `timestamptz`，前端适配层转回毫秒，页面无需改格式化函数。
3. **用户内嵌 `follows/fans/likes/collects/collectors` 数组**，多用户共享下不可用，必须改为关系表；页面读取这些字段的地方需要适配为计数/布尔标记。
4. **钱包余额只在前端计算**，无数据库约束；并发支付会产生超扣，必须由数据库函数与约束兜底。
5. **匿名帖仅在展示层隐藏作者**（`js/components.js:143-151`、`js/pages/forum.js:81`），接口仍可拿到 `authorId`；新架构必须在视图/接口层裁剪，管理员通过专用 RPC 追溯。
6. **审计日志可被 `Store.reset()` 清空**（`js/pages/mine.js:73`），不满足不可篡改要求。

### 1.2.3 存量架构约束（增量设计必须尊重）

1. **同步渲染约束**：`Router.render` 同步取字符串，所有页面处理器当前同步。引入远程 API 后必须让路由器支持 Promise，或在启动时预取数据。推荐前者，改动集中在 `router.js` 与页面函数的 `async/await`。
2. **`S.Auth.current()` 被大量同步调用**：不能直接改成异步。设计上保留一个同步的「当前会话快照」`Sess.current`，登录/刷新后写入内存，页面继续同步读取；只有登录、登出、刷新资料走异步。
3. **页面直连 Store**：为减少页面改动，`Store` 保留同名只读 API（`all/find/where`），但数据来源改为「服务端响应写入的内存缓存」；写操作一律经 `S.*`，禁止页面再直接 `Store.insert/update/remove`（现有 `commission.js:149` 的举报直插需改为 `S.Report.create`）。
4. **无构建、无框架**：继续使用普通 `<script>` 与全局命名空间，不引入打包器；新增文件按依赖顺序插入 `index.html`、`admin.html`。
5. **GitHub Pages 子路径**：所有资源引用保持相对路径；hash 路由天然规避 404；不得使用根路径 `/api` 的相对写法，API 基址必须来自 `config.js`。
6. **UI 不变约束**：不新增全紫色按钮；沿用 `.card`、`.tag`、`.status`、胶囊筛选条；新增的只读横幅、登录提示复用现有 `.card`/`.toast` 视觉。
7. **零依赖 AI 降级**：`js/ai.js` 的本地规则必须保留，作为模型服务不可用时的兜底，不能因后端接入而删除。

### 1.2.4 匹配度结论

- **可直接复用**：页面结构、视觉规范、hash 路由、业务状态机语义、AI 本地规则、表单校验规则、卡片渲染组件。
- **必须重构**：身份与会话、全部写操作的服务端校验、计数与社交关系、钱包与交易、匿名脱敏、后台鉴权与审计。
- **必须新增**：API 客户端、会话刷新、RLS、事务型 RPC、对象存储、定时任务、迁移与降级、健康检查与 CORS。
- **改造风险最高的三处**：同步渲染改异步、页面直连 Store 的缓存兼容、钱包/订单并发事务。这三处决定改造能否保持「页面层最小改动」。
# 二、增量设计方案

## 2.1 实现模型

### 2.1.1 上下文视图

系统对外关系如下：浏览器从 GitHub Pages 获取静态资源；业务读写经 HTTPS 调用 Supabase（Auth、PostgREST、Edge Functions、Storage）；定时任务由 Supabase `pg_cron`/Scheduled Functions 触发；可选 AI 模型由 Edge Function 代理；可选 Cloudflare Worker 作为统一 API 网关，承担 CORS 白名单、限流与自定义域名。

```plantuml
@startuml
skinparam backgroundColor #FFFFFF
skinparam componentStyle rectangle
skinparam nodeSep 40

actor "游客/普通用户/管理员" as User
node "浏览器\nChrome/Edge/Safari/微信" as Browser
cloud "GitHub Pages\n静态前端\nindex.html/admin.html" as Pages
cloud "可选：Cloudflare Worker\nAPI 网关/CORS/限流" as GW
node "Supabase Auth\nGoTrue" as Auth
node "Supabase PostgREST\n自动 REST" as Rest
node "Supabase Edge Functions\n业务入口" as Fn
database "PostgreSQL\n共享数据 + RLS" as DB
node "Supabase Storage\ncampus-media" as Storage
node "pg_cron / Scheduled Functions\n过期/清理/备份检查" as Cron
cloud "AI 模型服务\n可选" as AI

User --> Browser : 操作
Browser --> Pages : HTTPS 获取 HTML/CSS/JS
Browser --> GW : HTTPS JSON / 30s 轮询
GW --> Auth : /auth/v1/*
GW --> Rest : /rest/v1/*
GW --> Fn : /functions/v1/*
Fn --> DB : SQL / RPC
Rest --> DB : RLS 约束查询
Auth --> DB : auth schema
Fn --> Storage : 签名 URL
Storage --> Browser : 图片 CDN
Fn --> AI : 代理调用（密钥仅服务端）
Cron --> DB : 定时更新/清理
@enduml
```

通信协议与频率：

| 链路 | 协议 | 频率/说明 |
|---|---|---|
| Pages → 浏览器 | HTTPS 静态资源 | 首次加载 + 浏览器缓存 |
| 前端 → Auth | HTTPS JSON | 登录/刷新/登出，低频 |
| 前端 → PostgREST | HTTPS JSON | 公开读与本人读，按页请求 |
| 前端 → Edge Functions | HTTPS JSON | 全部写操作、管理端、AI、迁移 |
| 前端 → 通知未读数 | HTTPS JSON | 30s 轮询，页面可见时启用 |
| Edge Function → AI | HTTPS | 按用户提问触发，超时 8s |
| Cron → DB | 内部 SQL | 每分钟过期判定；每日清理/备份检查 |

### 2.1.2 服务/组件总体架构

**前端包（GitHub Pages）**

| 组件 | 职责 | 关键约束 |
|---|---|---|
| `config.js` | 注入环境、API 基址、Supabase URL、anon key | 只含公开信息，不含 service_role/AI key |
| `api.js` | 传输、鉴权、刷新、重试、错误码、缓存、降级 | 唯一出网入口，页面不得直接 `fetch` |
| `store.js` | 内存缓存 + 只读快照 + 旧库读取 | 保留 `all/find/where`，写操作下沉到 service |
| `service.js` | 业务门面，保持 `S.*` 方法名 | 方法改 Promise，返回结构兼容 `{ok,msg,user,...}` |
| `router.js` | hash 路由 + 异步渲染 + 路由守卫 | 支持 Promise，URL 不变 |
| `pages/*.js` | 页面渲染与交互 | 仅改数据获取为 `await`，DOM/样式不动 |
| `components.js` | 导航、通知铃、AI、卡片、分页 | 通知未读数读缓存，不阻塞渲染 |
| `admin.js` | 后台六视图 | 管理员令牌 + 服务端角色校验 |
| `ai.js` | 本地规则引擎 | 保留为模型失败兜底 |

**服务端包（Supabase）**

| 组件 | 职责 | 关键设计 |
|---|---|---|
| Auth | 注册、登录、刷新、登出、密码哈希 | 学号映射为内部合成邮箱；`app_metadata.role` 标记管理员 |
| PostgREST | 公开读、本人读、字典读 | 只开放 SELECT；写操作不直接暴露 |
| Edge Functions | 写业务入口、管理端、注册登录、AI、上传、迁移、健康检查 | 统一鉴权、参数校验、CORS、请求 ID、结构化日志 |
| PostgreSQL | 共享数据、约束、RLS、事务函数 | 金额与状态变更全部在函数内完成 |
| Storage | 图片对象 | 桶策略、5MB、MIME 白名单 |
| pg_cron | 过期、清理、对账 | 幂等 SQL 函数 |

**为什么选 Supabase（D-01/D-02/D-03）**

1. 需求同时需要「关系型数据 + 多用户鉴权 + 行级权限 + 文件存储 + 定时任务」，Supabase 一套平台覆盖，避免自建 Node 服务的部署、运维、备份与鉴权开发量。
2. PostgreSQL 的约束、唯一索引、行锁和事务函数正好解决钱包、选定接单人、闲置支付的并发一致性（REQ-NFR-08/09）。
3. RLS 能在数据库层实现「服务端独立校验资源归属」（REQ-NFR-12），即使前端被篡改也无法越权。
4. 前端仍可保持零构建：直接用 `fetch` 调 Auth/PostgREST/Functions，不引入 SDK 与打包器。
5. 免费额度足够校园演示；生产可按需升级。国内访问速度是已知风险，预留「Cloudflare Worker 网关 + 自定义域名」与「华为云/自建 Node + PostgreSQL」两条替代路径。

**替代方案对比**

| 方案 | 优点 | 缺点 | 结论 |
|---|---|---|---|
| Supabase | Auth/DB/RLS/Storage/定时任务一体；PostgreSQL 事务强；开发快 | 国内访问波动；平台绑定 | **推荐** |
| Firebase | 实时能力强、前端 SDK 成熟 | Firestore 事务与聚合统计弱；复杂订单事务难；RLS 等价能力弱 | 不选 |
| Cloudflare Workers + D1 | 边缘快、成本低 | D1 事务/连接受限；鉴权、存储、定时任务需自建；SQL 能力弱 | 备选，仅网关层 |
| Node(Express/Nest) + PostgreSQL | 完全可控、易迁国内云 | 需自建鉴权、部署、备份、监控；工作量最大 | 国内正式版备选 |
| 华为云（RDS + 函数工作流 + OBS） | 国内合规与速度好 | 平台组件多、集成成本高；演示阶段过重 | 正式商用备选 |

**配置项**

| 配置 | 位置 | 是否敏感 | 说明 |
|---|---|---|---|
| `env` | `config.js` | 否 | `dev`/`prod`，决定默认 API 与日志级别 |
| `apiBase` | `config.js` | 否 | Supabase 项目 URL 或 Worker 网关地址 |
| `supabaseAnonKey` | `config.js` | 否（公开） | 仅能触发 RLS 允许的操作；不是 secret |
| `allowedOrigins` | Edge Function 环境变量 | 否 | GitHub Pages、自定义域名、localhost |
| `serviceRoleKey` | Supabase/CI 环境变量 | **是** | 仅服务端/脚本使用，绝不进前端 |
| `aiApiKey` | Edge Function 环境变量 | **是** | 仅 AI 代理使用 |
| `adminBootstrap` | 本地脚本参数 | **是** | 一次性创建管理员，不落库明文 |

### 2.1.3 关键决策 D-01 ~ D-15

| 编号 | 决策点 | 推荐决策 | 理由 | 备选与触发条件 |
|---|---|---|---|---|
| D-01 | 后端技术选型 | **Supabase** | 一套平台覆盖鉴权、Postgres、RLS、Storage、定时任务；事务能力强；前端零构建可接 | 国内访问持续不达标时，迁华为云 RDS + 函数工作流；接口层保持 REST 不变 |
| D-02 | 托管平台 | **Supabase 托管 + GitHub Pages 前端**；可选 Cloudflare Worker 网关 | 静态与后端域名分离，符合 REQ-DEP-03/11；Worker 解决自定义域名与统一 CORS | 需要备案域名时，前端迁国内对象存储静态托管，后端迁华为云 |
| D-03 | 鉴权方案 | **Supabase Auth（GoTrue）+ `app_metadata.role`** | 密码哈希、刷新令牌、吊销、会话恢复由平台负责；管理员角色写入 JWT 且用户不可自改 | 若必须完全自建，使用 Argon2 + 自签 JWT + `sessions` 表，但工作量和风险显著增加 |
| D-04 | 图片存储 | **Supabase Storage 桶 `campus-media`**，前端压缩 WebP 后直传签名 URL | 避免 Base64 入库导致行膨胀；CDN 读取；类型/大小策略集中 | 流量大时切外部图床/OSS，数据库只存 URL，前端无感 |
| D-05 | 通知实时性 | **先 30s 轮询未读数，后续可选 Realtime/SSE** | 满足 REQ-NOTI-08；实现简单、可降级；避免 WebSocket 连接成本 | 在线用户量大时启用 Supabase Realtime，仅订阅本人频道 |
| D-06 | 交易与余额 | **继续平台内模拟支付，界面明确标注「演示」** | 真实支付涉及资质、分账、退款、风控，超出范围；现有闭环可完整演示 | 未来接真实支付需新增支付单、回调验签、对账与合规评审 |
| D-07 | 冻结失败策略 | **余额不足禁止选定接单人**，返回 `INSUFFICIENT_BALANCE` | 保证「选定即冻结」的资金闭环；避免无担保接单 | 如业务允许信用担保，新增「授信额度」而非取消冻结 |
| D-08 | 注册准入 | **开放注册 + 可配置邀请码开关**；生产默认开启邀请码，演示环境关闭 | 兼顾演示便利与垃圾账号控制；邀请码由管理员生成 | 学校提供学号白名单时，改为白名单校验，接口不变 |
| D-09 | 实名认证方式 | **规则校验（姓名/学号/班级/手机号）+ 管理员抽查** | 不对接学校接口即可满足演示；管理员可禁用/追溯 | 后续接学校统一身份认证，仅替换 `verify` 实现 |
| D-10 | 旧数据迁移 | **首次登录提示、用户手动确认、幂等、可跳过** | 尊重用户选择；避免自动导入脏数据；满足 REQ-MIG-01~06 | 不提供自动导入；云端始终为唯一权威源 |
| D-11 | 演示种子数据 | **提供管理员开关，生产默认关闭** | 演示需要数据；生产不能被种子污染 | 演示环境可用 `seed.sql` 一键初始化，清除仅保留管理员 |
| D-12 | AI 助手 | **本地规则优先 + 可选后端模型代理** | 无密钥也能用；有密钥时效果更好；密钥不落前端 | 模型不可用自动回落本地，符合 REQ-AI-05 |
| D-13 | 管理后台形态 | **同站点 `admin.html` + 独立入口 + 服务端角色校验** | 复用现有后台页面与样式；部署简单；安全边界由 API 保证 | 安全要求更高时拆独立域名/独立应用，接口不变 |
| D-14 | 域名与合规 | **演示期使用 `github.io`；正式使用再评估自定义域名与备案** | 避免备案阻塞演示；GitHub Pages 免费 HTTPS | 面向国内正式运营时使用国内云+备案域名，前端后端同域或子域 |
| D-15 | 数据保留与删除 | **通知 90 天、审计日志 180 天；业务数据软删除长期保留** | 控制存储与隐私风险；审计满足追责窗口 | 合规要求变化时通过环境变量调整保留天数 |
### 2.1.4 实现设计文档

#### （1）委托订单状态机

状态取值与存量一致：`待接单 → 已接单 → 进行中 → 待验收 → 已完成`；`待接单/已接单 → 已取消`；`待接单 → 已过期`。所有状态变更必须走 `PATCH /api/commissions/{id}/status` 或专用 RPC，禁止直接 UPDATE。

```plantuml
@startuml
skinparam backgroundColor #FFFFFF
[*] --> 待接单 : 发布委托
待接单 --> 已接单 : 发布人选定接单人\n事务内冻结金额
待接单 --> 已取消 : 发布人取消
待接单 --> 已过期 : 超过截止时间\n定时任务或惰性判定
已接单 --> 进行中 : 发布人开始进行
已接单 --> 已取消 : 发布人取消\n解冻并退款
进行中 --> 待验收 : 发布人提交验收
待验收 --> 已完成 : 发布人或接单人确认\n事务内结算打款
已完成 --> [*]
已取消 --> [*]
已过期 --> [*]
note right of 已接单 : 仅发布人可取消；接单人不能单方取消
note right of 已完成 : 结算流水以 orderNo 幂等
@enduml
```

合法性校验矩阵：

| 当前状态 | 目标状态 | 允许角色 | 附加条件 |
|---|---|---|---|
| 待接单 | 已接单 | 发布人 | 选定申请存在、余额 ≥ 报价、未过期 |
| 待接单/已接单 | 已取消 | 发布人 | 已接单时先解冻退款 |
| 待接单 | 已过期 | 系统 | `deadline < now()` |
| 已接单 | 进行中 | 发布人 | 已绑定接单人 |
| 进行中 | 待验收 | 发布人 | 已绑定接单人 |
| 待验收 | 已完成 | 发布人或接单人 | 未结算；重复调用返回首次结果 |
| 其他 | 任意 | — | `INVALID_STATE_TRANSITION` |

#### （2）选定接单人事务

```plantuml
@startuml
skinparam backgroundColor #FFFFFF
actor "发布人" as P
participant "api.js" as F
participant "Edge Function\ncommissions-accept" as E
database "PostgreSQL" as D
participant "通知" as N

P -> F : 点击「选定」
F -> E : POST /api/commissions/{id}/accept {bidId}
E -> D : 校验 JWT + 发布人归属
E -> D : BEGIN
E -> D : SELECT commission FOR UPDATE
E -> D : 校验状态=待接单 且未过期
E -> D : SELECT bid FOR UPDATE 校验属于该委托
E -> D : SELECT wallet FOR UPDATE 校验 balance >= quote
E -> D : UPDATE wallet 扣可用/加冻结
E -> D : UPDATE bid 选中，其他申请置未选中
E -> D : UPDATE commission 已接单/acceptedBy/frozenAmount/timeline
E -> D : INSERT audit_log
E -> D : COMMIT
E -> N : 生成「接单」通知（异步可重试）
E --> F : 200 {commission, wallet}
F --> P : 成功并刷新详情
@enduml
```

实现要点：

1. 行锁顺序固定为「委托 → 申请 → 钱包」，避免死锁。
2. 余额不足时不冻结也不改变任何状态，返回 `INSUFFICIENT_BALANCE`（D-07）。
3. 冻结金额取申请报价；若报价缺失则取委托标价。
4. 同一委托的「选中」由部分唯一索引保证最多一条。
5. 通知写入失败不回滚主事务，记录 `notification_outbox` 由重试任务补发（REQ-NOTI 异常场景）。

#### （3）闲置支付事务

```plantuml
@startuml
skinparam backgroundColor #FFFFFF
actor "买家" as B
participant "Edge Function\ngoods-pay" as E
database "PostgreSQL" as D
participant "通知" as N

B -> E : POST /api/goods/{id}/pay
E -> D : BEGIN
E -> D : SELECT goods FOR UPDATE
E -> D : 校验非卖家、状态在售/本人已预订、未售出/未下架
E -> D : SELECT 买家钱包 FOR UPDATE 校验余额
E -> D : SELECT 卖家钱包 FOR UPDATE
E -> D : 扣买家、加卖家
E -> D : UPDATE goods 已售出/buyerId/soldAt
E -> D : INSERT 买家支出流水 + 卖家收入流水\n唯一键 orderNo+type
E -> D : 其他待处理想要置已拒绝
E -> D : COMMIT
E -> N : 通知卖家「闲置售出」
@enduml
```

实现要点：

1. `orderNo` 在商品创建时生成并唯一；重复支付返回已有交易结果，不重复记账（REQ-GOODS-13、REQ-WALLET-05）。
2. 已预订且买家非本人时拒绝；已售出/已下架时拒绝。
3. 余额不足不扣款、不改状态。
4. 交易流水为只追加，不允许 UPDATE/DELETE。

#### （4）登录、刷新与锁定

```plantuml
@startuml
skinparam backgroundColor #FFFFFF
actor "用户" as U
participant "前端" as F
participant "Edge Function\nauth-login" as E
participant "Supabase Auth" as A
database "PostgreSQL" as D

U -> F : 学号 + 密码
F -> E : POST /api/auth/login
E -> D : 查询 profile（banned / locked_until）
alt 已禁言
  E --> F : 403 ACCOUNT_BANNED
else 已锁定
  E --> F : 429 ACCOUNT_LOCKED + 剩余时间
else 正常
  E -> A : 校验合成邮箱 + 密码
  alt 凭证错误
    E -> D : failed_count + 1；达到 5 次写 locked_until
    E --> F : 401 INVALID_CREDENTIALS
  else 成功
    E -> D : 清零失败计数；写登录审计（IP/UA）
    E --> F : accessToken + refreshToken + user
  end
end
F -> F : 写入内存会话 + localStorage 会话快照
U -> F : 后续请求
F -> F : accessToken 过期（401 TOKEN_EXPIRED）
F -> A : POST /auth/v1/token?grant_type=refresh_token
A --> F : 新令牌
F -> F : 重放原请求一次
@enduml
```

实现要点：

1. 学号到邮箱的映射规则固定为 `<sid>@campus.local`，仅服务端使用；用户不感知邮箱。
2. 登录失败计数、锁定时间存 `login_attempts`，按学号 + IP 维度统计，15 分钟自动解锁。
3. 刷新采用单飞锁，避免并发 401 触发多次刷新；刷新失败清空会话并跳转登录。
4. 令牌只放 `Authorization: Bearer`，禁止查询参数；`api.js` 发现 `?token=` 直接拒绝。
5. 登出调用 Auth 吊销当前 refresh token，并将 `sessions.revoked=true`。

#### （5）通知生成与合并

- 主业务事务成功后，写 `notifications`；如果失败，写 `notification_outbox`，由定时任务重试。
- 去重键 `dedupe_key = userId + type + refType + refId + 5分钟时间桶`，同目标同类型 5 分钟内合并为一条汇总（REQ-NOTI 通知风暴）。
- 不给自己发通知：生成前比较 `actorId` 与接收者。
- 未读数通过 `GET /api/notifications/unread-count` 返回；前端 30s 轮询，页面隐藏时暂停。
- 点击通知先 `PATCH .../read`，再根据 `refType` 跳转；对象已删除时提示「内容已删除」并留在通知页。

#### （6）离线降级与缓存

| 状态 | 判定 | 读行为 | 写行为 | 用户感知 |
|---|---|---|---|---|
| 在线 | 健康检查成功且请求正常 | 正常 API | 正常 API | 无 |
| 弱网 | 单次请求超时，重试中 | 先展示缓存，后台刷新 | 禁止提交，提示重试 | Toast「网络不稳定，正在重试」 |
| 降级 | 健康检查失败/连续 3 次请求失败/`apiBase` 为空 | 只读最近缓存 | 按钮禁用 | 顶部横幅「服务暂不可用，当前为只读模式」 |
| 离线 | `navigator.onLine=false` | 只读缓存 | 禁用 | 横幅「当前离线」 |

缓存策略：

1. `api.js` 对 GET 响应写入内存 LRU（默认 200 条）与 localStorage 快照（按用户隔离，单条响应上限 200KB，总量上限 4MB）。
2. 缓存键包含路径、查询参数、用户 ID；带 TTL（列表 60s、详情 120s、字典 24h）。
3. 写成功后主动失效相关键：帖子列表、帖子详情、委托详情、闲置详情、钱包、通知。
4. 乐观更新仅用于点赞/收藏/已读：先改缓存并重渲染，失败回滚并提示；订单、支付、选定接单人不做乐观更新。
5. 云端是唯一权威源，本地缓存永不回写（REQ-MIG-09）。

#### （7）权限与角色扩展点

- `is_admin()` 作为 RLS 与 RPC 的统一判定函数，读取 JWT 的 `app_metadata.role`，避免每次查表。
- 管理员角色只能由 service_role 在初始化脚本中写入，前台资料接口不接受 `role/isAdmin` 字段（REQ-ADMIN-13）。
- 实名豁免仅管理员；禁言对全部写操作生效，浏览不受影响。
- 资源归属校验统一在 Edge Function/RPC 内完成，前端隐藏按钮不作为安全边界。
## 2.2 接口设计

### 2.2.1 总体设计

**接口分类与稳定性**

| 分组 | 接口编号 | 主要职责 | 稳定性 |
|---|---|---|---|
| 鉴权 | API-01 ~ API-04 | 注册、登录、刷新、登出 | 稳定 |
| 用户与社交 | API-05 ~ API-10 | 本人资料、实名、他人主页、关注 | 稳定 |
| 论坛 | API-11 ~ API-19 | 帖子、点赞、收藏、举报、评论 | 稳定 |
| 委托 | API-20 ~ API-28 | 发布、申请、选定、状态、留言、评价 | 稳定 |
| 闲置 | API-29 ~ API-37 | 发布、编辑、想要、预订、支付、举报 | 稳定 |
| 通知 | API-38 ~ API-41 | 列表、未读数、已读 | 稳定 |
| 钱包 | API-42 ~ API-43 | 余额、流水 | 稳定 |
| 搜索 | API-44 | 四类全局搜索 | 稳定 |
| 管理端 | API-45 ~ API-56 | 看板、审计、用户、订单、举报、日志 | 稳定 |
| 可选能力 | API-57 ~ API-60 | AI、迁移、健康检查、上传 | 迁移/健康检查稳定，AI/上传实验 |

**统一约定**

1. **基址**：`config.apiBase` 指向 Worker 网关或 Supabase Functions 基址；公开契约一律以 `/api` 开头。破坏性变更启用 `/api/v2`，旧版并行至少一个大版本（REQ-NFR-23）。
2. **鉴权头**：`Authorization: Bearer <accessToken>`；公开接口可匿名。令牌不得出现在 URL（REQ-AUTH-16）。
3. **内容类型**：`application/json; charset=utf-8`；上传使用 `multipart/form-data` 或签名直传。
4. **成功响应**：单对象 `{ "data": {...}, "requestId": "..." }`；列表 `{ "data": [...], "page": { "page":1, "pageSize":20, "total":123, "hasMore":true, "nextCursor":"..." }, "requestId":"..." }`。
5. **错误响应**：`{ "code": "VALIDATION_ERROR", "message": "标题不能为空", "requestId": "...", "details": [{"field":"title"}] }`；生产环境不返回堆栈（REQ-DEP-13）。
6. **分页**：默认 `page=1&pageSize=20`，`pageSize` 上限 50；深度分页使用 `cursor`。
7. **幂等**：所有写接口接受 `Idempotency-Key` 头；支付、选定、结算、迁移强制幂等键；服务端保存 24 小时。
8. **时间**：服务端返回 ISO 8601；`api.js` 适配为毫秒数，页面 `U.fmtTime/fromNow` 零改动。
9. **命名**：服务端 `snake_case`，`api.js` 统一转 `camelCase`；页面继续使用现有字段名（`desc/quality/origin/acceptedBy`）。
10. **限流**：登录 10 次/分钟/IP；普通写 60 次/分钟/用户；读 300 次/分钟/用户。

**统一错误码**

| 错误码 | HTTP | 含义 | 前端处理 |
|---|---|---|---|
| `VALIDATION_ERROR` | 400 | 字段缺失/格式错误 | 定位字段并提示 |
| `UNAUTHORIZED` | 401 | 未登录或令牌缺失 | 跳登录并记录回跳 |
| `INVALID_CREDENTIALS` | 401 | 学号或密码错误 | 统一提示，不区分原因 |
| `TOKEN_EXPIRED` | 401 | access token 过期 | 单飞刷新后重放 |
| `FORBIDDEN` | 403 | 无权限/非资源归属 | 提示无权限 |
| `ACCOUNT_BANNED` | 403 | 账号禁言 | 提示并禁止写操作 |
| `NOT_VERIFIED` | 403 | 未实名 | 引导实名认证 |
| `NOT_FOUND` | 404 | 对象不存在或已删除 | 提示内容已删除 |
| `CONFLICT` | 409 | 状态冲突/并发失败 | 提示刷新后重试 |
| `DUPLICATE` | 409 | 重复申请/重复评价/重复关注 | 幂等成功或提示已存在 |
| `INVALID_STATE_TRANSITION` | 409 | 非法状态流转 | 刷新详情 |
| `INSUFFICIENT_BALANCE` | 409 | 余额不足 | 提示充值/降低报价 |
| `ACCOUNT_LOCKED` | 429 | 连续失败锁定 | 显示剩余锁定时间 |
| `RATE_LIMITED` | 429 | 触发限流 | 退避重试 |
| `PAYLOAD_TOO_LARGE` | 413 | 图片/请求过大 | 压缩后重试 |
| `UNSUPPORTED_MEDIA_TYPE` | 415 | 文件类型不允许 | 提示支持的格式 |
| `OFFLINE_READONLY` | 503 | 降级只读 | 禁用写并横幅提示 |
| `DB_UNAVAILABLE` | 503 | 数据库不可用 | 重试/降级 |
| `INTERNAL_ERROR` | 500 | 未预期错误 | 展示 requestId |
| `NETWORK_CORS_ERROR` | 客户端 | 浏览器拦截/CORS 失败 | 提示联系管理员 |

### 2.2.2 接口清单

> 入参/出参只列关键字段；完整 DTO 见 2.3。`L` 表示登录，`V` 表示登录且实名，`A` 表示管理员，`O` 表示资源归属校验，`P` 表示公开。

**鉴权**

| 编号 | 方法与路径 | 鉴权 | 入参 | 出参 | 主要错误 |
|---|---|---|---|---|---|
| API-01 | POST `/api/auth/register` | P | `sid,name,password,class,phone,college?,inviteCode?` | `user,accessToken,refreshToken` | `VALIDATION_ERROR,DUPLICATE,PHONE_LIMIT_EXCEEDED,INVITE_INVALID` |
| API-02 | POST `/api/auth/login` | P | `sid,password` | `user,accessToken,refreshToken` | `INVALID_CREDENTIALS,ACCOUNT_BANNED,ACCOUNT_LOCKED` |
| API-03 | POST `/api/auth/refresh` | 刷新令牌 | `refreshToken` | 新双令牌 | `TOKEN_EXPIRED,UNAUTHORIZED` |
| API-04 | POST `/api/auth/logout` | L | — | `{ok:true}` | `UNAUTHORIZED` |

**用户与社交**

| 编号 | 方法与路径 | 鉴权 | 入参 | 出参 | 主要错误 |
|---|---|---|---|---|---|
| API-05 | GET `/api/users/me` | L | — | 完整本人资料 + `wallet` 摘要 | `UNAUTHORIZED` |
| API-06 | PATCH `/api/users/me` | L | `name?,class?,phone?,bio?,avatar?,college?` | 更新后资料 | `VALIDATION_ERROR,DUPLICATE` |
| API-07 | POST `/api/users/me/verify` | L | `name,sid,class,phone` | `verified:true` | `IDENTITY_CONFLICT,VALIDATION_ERROR` |
| API-08 | GET `/api/users/{id}` | P | `page?,pageSize?` | 脱敏资料 + 非匿名帖子分页 | `NOT_FOUND` |
| API-09 | POST `/api/users/{id}/follow` | L | — | `{following:true,followCount}` | `CANNOT_FOLLOW_SELF,DUPLICATE` |
| API-09 | DELETE `/api/users/{id}/follow` | L | — | `{following:false,followCount}` | `NOT_FOUND` |
| API-10 | GET `/api/users/me/follows` | L | `page,pageSize` | 关注列表（脱敏） | `UNAUTHORIZED` |
| API-10 | GET `/api/users/me/fans` | L | `page,pageSize` | 粉丝列表（脱敏） | `UNAUTHORIZED` |

**论坛**

| 编号 | 方法与路径 | 鉴权 | 入参 | 出参 | 主要错误 |
|---|---|---|---|---|---|
| API-11 | GET `/api/posts` | P | `page,pageSize,tag?,college?,kw?,sort=new\|hot,author?` | 帖子列表 + 分页 | `VALIDATION_ERROR` |
| API-12 | POST `/api/posts` | V | `title,content,tags?,college?,images?,anonymous?,isNotice?` | 新帖 | `VALIDATION_ERROR,NOT_VERIFIED,ACCOUNT_BANNED` |
| API-13 | GET `/api/posts/{id}` | P | — | 帖子详情（匿名裁剪）+ `likedByMe` | `NOT_FOUND` |
| API-14 | DELETE `/api/posts/{id}` | L+O/A | — | `{ok:true}` | `FORBIDDEN,NOT_FOUND` |
| API-15 | POST `/api/posts/{id}/like` | L | — | `{liked:true,likeCount}` | `NOT_FOUND,DUPLICATE` |
| API-15 | DELETE `/api/posts/{id}/like` | L | — | `{liked:false,likeCount}` | `NOT_FOUND` |
| API-16 | POST `/api/posts/{id}/collect` | L | — | `{collected:true,collectCount}` | `NOT_FOUND,DUPLICATE` |
| API-16 | DELETE `/api/posts/{id}/collect` | L | — | `{collected:false,collectCount}` | `NOT_FOUND` |
| API-17 | POST `/api/posts/{id}/report` | L | `reason` | `reportId,status` | `VALIDATION_ERROR,NOT_FOUND` |
| API-18 | GET `/api/posts/{id}/comments` | P | `page,pageSize` | 一级评论 + 楼中楼 | `NOT_FOUND` |
| API-18 | POST `/api/posts/{id}/comments` | V | `content,parentId?` | 新评论 | `VALIDATION_ERROR,NOT_VERIFIED,NOT_FOUND` |
| API-19 | POST `/api/comments/{id}/like` | L | — | `{liked:true,likeCount}` | `NOT_FOUND` |
| API-19 | DELETE `/api/comments/{id}/like` | L | — | `{liked:false,likeCount}` | `NOT_FOUND` |

**委托**

| 编号 | 方法与路径 | 鉴权 | 入参 | 出参 | 主要错误 |
|---|---|---|---|---|---|
| API-20 | GET `/api/commissions` | P | `page,pageSize,cat?,status?,kw?,minPrice?,maxPrice?,sort=new\|price\|hot` | 委托列表 + 分页 | `VALIDATION_ERROR` |
| API-21 | POST `/api/commissions` | V | `title,desc,category,price,deadline,location,bargainable?,images?` | 新委托（含 `orderNo`） | `VALIDATION_ERROR,NOT_VERIFIED` |
| API-22 | GET `/api/commissions/{id}` | P | — | 详情 + 申请列表（按角色裁剪）+ 留言（按角色） | `NOT_FOUND` |
| API-23 | POST `/api/commissions/{id}/bids` | V | `quote?,note?` | `bid` | `CANNOT_BID_SELF,INVALID_STATE,DUPLICATE,NOT_VERIFIED` |
| API-24 | POST `/api/commissions/{id}/accept` | L+O | `bidId` | `commission,wallet` | `FORBIDDEN,INVALID_STATE,INSUFFICIENT_BALANCE` |
| API-25 | PATCH `/api/commissions/{id}/status` | L+O | `status` | 更新后委托 | `INVALID_STATE_TRANSITION,FORBIDDEN` |
| API-26 | POST `/api/commissions/{id}/collect` | L | — | `{collected:true,collectCount}` | `NOT_FOUND` |
| API-26 | DELETE `/api/commissions/{id}/collect` | L | — | `{collected:false,collectCount}` | `NOT_FOUND` |
| API-27 | GET `/api/commissions/{id}/messages` | L+双方 | `page,pageSize` | 留言列表 | `FORBIDDEN,NOT_FOUND` |
| API-27 | POST `/api/commissions/{id}/messages` | L+双方 | `content` | 新留言 | `FORBIDDEN,VALIDATION_ERROR` |
| API-28 | POST `/api/commissions/{id}/reviews` | L+双方 | `score,content?` | `review,credit` | `ALREADY_REVIEWED,INVALID_STATE,FORBIDDEN` |

**闲置**

| 编号 | 方法与路径 | 鉴权 | 入参 | 出参 | 主要错误 |
|---|---|---|---|---|---|
| API-29 | GET `/api/goods` | P | `page,pageSize,cat?,quality?,kw?,minPrice?,maxPrice?,sort=new\|price\|hot` | 闲置列表 + 分页 | `VALIDATION_ERROR` |
| API-30 | POST `/api/goods` | V | `title,desc,category,quality,price,origin?,location,contact?,bargainable?,images?` | 新闲置（含 `orderNo`） | `VALIDATION_ERROR,NOT_VERIFIED` |
| API-31 | GET `/api/goods/{id}` | P | — | 详情；`contact` 仅买卖双方可见 | `NOT_FOUND` |
| API-32 | PATCH `/api/goods/{id}` | L+卖家 | `price?,origin?,status?(onshelf/offshelf)` | 更新后闲置 | `FORBIDDEN,INVALID_STATE_TRANSITION` |
| API-33 | POST `/api/goods/{id}/wants` | V | `note?` | `want` | `CANNOT_WANT_SELF,INVALID_STATE,DUPLICATE,NOT_VERIFIED` |
| API-34 | POST `/api/goods/wants/{id}/accept` | L+卖家 | — | `goods,want` | `FORBIDDEN,INVALID_STATE` |
| API-34 | POST `/api/goods/wants/{id}/reject` | L+卖家 | — | `want` | `FORBIDDEN,NOT_FOUND` |
| API-35 | POST `/api/goods/{id}/pay` | L | `idempotencyKey` | `goods,transactions,wallet` | `INSUFFICIENT_BALANCE,INVALID_STATE,CONFLICT` |
| API-36 | POST `/api/goods/{id}/collect` | L | — | `{collected:true,collectCount}` | `NOT_FOUND` |
| API-36 | DELETE `/api/goods/{id}/collect` | L | — | `{collected:false,collectCount}` | `NOT_FOUND` |
| API-37 | POST `/api/goods/{id}/report` | L | `reason` | `reportId,status` | `VALIDATION_ERROR,NOT_FOUND` |

**通知与钱包**

| 编号 | 方法与路径 | 鉴权 | 入参 | 出参 | 主要错误 |
|---|---|---|---|---|---|
| API-38 | GET `/api/notifications` | L | `page,pageSize,unreadOnly?` | 通知列表 + `unreadCount` | `UNAUTHORIZED` |
| API-39 | GET `/api/notifications/unread-count` | L | — | `{unreadCount}` | `UNAUTHORIZED` |
| API-40 | PATCH `/api/notifications/{id}/read` | L+本人 | — | `{read:true,unreadCount}` | `FORBIDDEN,NOT_FOUND` |
| API-41 | PATCH `/api/notifications/read-all` | L | — | `{unreadCount:0}` | `UNAUTHORIZED` |
| API-42 | GET `/api/wallet/me` | L | — | `{balance,frozen,available}` | `UNAUTHORIZED` |
| API-43 | GET `/api/wallet/me/transactions` | L | `page,pageSize,type?` | 流水列表 + 分页 | `UNAUTHORIZED` |

**搜索**

| 编号 | 方法与路径 | 鉴权 | 入参 | 出参 | 主要错误 |
|---|---|---|---|---|---|
| API-44 | GET `/api/search` | P | `kw,type=all\|post\|commission\|goods\|user,page,pageSize` | 四类分组结果 + 各自分页；匿名裁剪、用户脱敏 | `VALIDATION_ERROR`（空关键词返回空结果并提示） |

**管理端**

| 编号 | 方法与路径 | 鉴权 | 入参 | 出参 | 主要错误 |
|---|---|---|---|---|---|
| API-45 | GET `/api/admin/stats` | A | — | 用户/帖子/委托/闲置/成交额/举报/交易/评价 + 状态分布 + 热门标签 + 最近交易 | `FORBIDDEN` |
| API-46 | GET `/api/admin/content` | A | `kw?,type?,page,pageSize` | 帖子/评论/闲置（含真实作者），匿名追溯写审计 | `FORBIDDEN` |
| API-47 | DELETE `/api/admin/posts/{id}` | A | `reason` | `{ok:true}` | `NOT_FOUND` |
| API-48 | DELETE `/api/admin/comments/{id}` | A | `reason` | `{ok:true}` | `NOT_FOUND` |
| API-49 | PATCH `/api/admin/goods/{id}/offshelf` | A | `reason` | 更新后闲置 | `NOT_FOUND,INVALID_STATE` |
| API-50 | GET `/api/admin/users` | A | `kw?,page,pageSize` | 用户列表（含完整学号/手机号） | `FORBIDDEN` |
| API-51 | PATCH `/api/admin/users/{id}/ban` | A | `banned,reason` | 更新后用户 | `NOT_FOUND` |
| API-52 | PATCH `/api/admin/users/{id}/credit` | A | `credit,reason` | `{credit}`（0–100） | `VALIDATION_ERROR,NOT_FOUND` |
| API-53 | GET `/api/admin/orders` | A | `type=commission\|goods\|transaction,page,pageSize` | 订单/流水列表 | `FORBIDDEN` |
| API-54 | GET `/api/admin/reports` | A | `status?,page,pageSize` | 举报列表（待处理优先） | `FORBIDDEN` |
| API-55 | PATCH `/api/admin/reports/{id}` | A | `result,action=mark\|delete` | 更新后举报 | `NOT_FOUND,INVALID_STATE` |
| API-56 | GET `/api/admin/audit-logs` | A | `page,pageSize` | 审计日志（只读，倒序） | `FORBIDDEN` |

**可选能力**

| 编号 | 方法与路径 | 鉴权 | 入参 | 出参 | 主要错误 |
|---|---|---|---|---|---|
| API-57 | POST `/api/ai/chat` | L | `message,context?` | `{text,cards?,action?,degraded}` | `RATE_LIMITED,INTERNAL_ERROR` |
| API-58 | POST `/api/migrations/local` | L | `migrateId,snapshot,options?` | `{imported,failed,skipped}` | `VALIDATION_ERROR,DUPLICATE` |
| API-59 | GET `/api/health` | P | — | `{status,db,version,time}` | `DB_UNAVAILABLE` |
| API-60 | POST `/api/uploads` | L | `file,type=post\|goods\|avatar` | `{url,path,expiresAt?}` | `PAYLOAD_TOO_LARGE,UNSUPPORTED_MEDIA_TYPE` |

### 2.2.3 关键接口详细说明

#### API-01 注册

- **接口签名**：`POST /api/auth/register`，请求体 `{ sid, name, password, class, phone, college?, inviteCode? }`，响应 `{ data: { user, accessToken, refreshToken } }`。
- **业务说明**：创建登录凭证、资料、钱包三件套；学号全局唯一；同一手机号最多绑定 3 个账号；邀请码开启时必须有效。
- **前置条件**：学号 8–12 位数字；密码 ≥6 位；手机号 11 位；姓名、班级非空。
- **后置条件**：`auth.users` 新增、`profiles` 新增（`verified=false,role=user,credit=80`）、`wallets` 新增（演示余额按配置）、写注册审计；返回已登录令牌。
- **异常映射**：字段错误→`VALIDATION_ERROR`；学号重复→`DUPLICATE`；手机号超限→`PHONE_LIMIT_EXCEEDED`；邀请码无效→`INVITE_INVALID`；Auth 创建失败→回滚并返回 `INTERNAL_ERROR`。
- **调用示例**：`POST /api/auth/register`，Body：`{"sid":"20210008","name":"周同学","password":"123456","class":"计科2101","phone":"13800001111"}`。

#### API-02 登录 / API-03 刷新

- **接口签名**：`POST /api/auth/login { sid, password }`；`POST /api/auth/refresh { refreshToken }`。
- **业务说明**：学号映射内部合成邮箱后交 Supabase Auth 校验；登录前检查禁言与锁定。
- **前置条件**：账号存在且未禁言、未锁定。
- **后置条件**：返回 accessToken（默认 1 小时）、refreshToken（默认 30 天，轮换）、用户摘要；写登录审计（时间、IP、UA）；失败计数清零。
- **异常映射**：凭证错误→`INVALID_CREDENTIALS`；禁言→`ACCOUNT_BANNED`；5 次失败→`ACCOUNT_LOCKED` 15 分钟；刷新失效→`TOKEN_EXPIRED`。
- **调用示例**：`POST /api/auth/login`，Body：`{"sid":"20210001","password":"123456"}`。

#### API-24 选定接单人

- **接口签名**：`POST /api/commissions/{id}/accept { bidId }`，响应 `{ data: { commission, wallet } }`。
- **业务说明**：发布人从申请中选定一人，原子完成状态、申请、冻结与通知。
- **前置条件**：调用者是发布人；委托为「待接单」且未过期；申请属于该委托；发布人可用余额 ≥ 报价。
- **后置条件**：委托「已接单」、`acceptedBy` 与 `frozenAmount` 写入、时间线追加；该申请「选中」，其余「未选中」；钱包可用减、冻结加；写审计；给接单人发通知。
- **异常映射**：非发布人→`FORBIDDEN`；状态已变→`INVALID_STATE_TRANSITION`；余额不足→`INSUFFICIENT_BALANCE`；重复调用且已选定同一人→幂等返回首次结果。
- **调用示例**：`POST /api/commissions/m6/accept`，Header：`Idempotency-Key: accept-m6-b123`，Body：`{"bidId":"b123"}`。

#### API-35 闲置支付

- **接口签名**：`POST /api/goods/{id}/pay { idempotencyKey }`，响应 `{ data: { goods, transactions, wallet } }`。
- **业务说明**：平台内模拟支付，原子完成扣款、加款、双流水、状态置「已售出」。
- **前置条件**：非卖家；物品「在售」或「已预订且买家本人」；买家余额 ≥ 售价；幂等键未使用。
- **后置条件**：买家余额减、卖家余额加；两条流水；物品「已售出」、绑定买家与售出时间；其他待处理想要置「已拒绝」；通知卖家。
- **异常映射**：他人已预订→`INVALID_STATE_TRANSITION`；余额不足→`INSUFFICIENT_BALANCE`；重复幂等键→返回首次结果；并发冲突→`CONFLICT`。
- **调用示例**：`POST /api/goods/g5/pay`，Header：`Idempotency-Key: pay-g5-u2-001`，Body：`{"idempotencyKey":"pay-g5-u2-001"}`。

#### API-58 本地数据迁移

- **接口签名**：`POST /api/migrations/local { migrateId, snapshot, options }`，响应 `{ data: { imported, failed, skipped } }`。
- **业务说明**：把当前登录用户在旧 localStorage 中的归属数据导入云端；不迁移其他用户、不迁移种子演示数据，除非显式选择。
- **前置条件**：登录；`migrateId` 由用户 ID + 旧库哈希 + 版本生成；`snapshot` 为旧库 JSON；单次请求上限 2MB，超出分批。
- **后置条件**：按「帖子→评论→委托→申请→闲置→想要→点赞/收藏→评价→通知」顺序导入；写 `migration_runs` 与 `legacy_map`；返回每类成功/失败/跳过数量；不改动本地数据。
- **异常映射**：结构不合法→`VALIDATION_ERROR`；重复 `migrateId`→幂等返回上次结果；部分条目失败→200 且 `failed` 列出原因。
- **调用示例**：`POST /api/migrations/local`，Header：`Idempotency-Key: mig-u1-a1b2c3`，Body：`{"migrateId":"u1-a1b2c3","snapshot":{...},"options":{"includeSeed":false}}`。

#### API-45 管理端看板

- **接口签名**：`GET /api/admin/stats`，响应 `{ data: { users, posts, commissions, goods, txAmount, pendingReports, txCount, reviewCount, commByStatus, goodsByStatus, hotTags, recentTransactions } }`。
- **业务说明**：服务端 SQL 聚合，数值必须与数据库一致；成交金额口径为「委托结算 + 闲置购买」，排除退款。
- **前置条件**：JWT `app_metadata.role=admin`。
- **后置条件**：只读，不写审计（查看统计不属于敏感操作）。
- **异常映射**：非管理员→`FORBIDDEN`；数据库不可用→`DB_UNAVAILABLE`。
- **调用示例**：`GET /api/admin/stats`，Header：`Authorization: Bearer <adminAccessToken>`。
## 2.3 数据模型

### 2.3.1 设计目标

1. **领域对齐**：表与 `spec.md` 第 6 章的 14 个领域对象一一对应，辅助表只承载关系与基础设施，不引入新的业务概念。
2. **多用户共享**：所有用户产生的内容归属 `auth.uid()`；匿名帖保留真实作者但通过视图/接口裁剪；管理员追溯走专用 RPC 并写审计。
3. **一致性**：金额、冻结、订单状态由数据库约束 + 事务函数保证；计数由触发器维护；幂等键防重复。
4. **兼容存量**：保留 `legacy_id` 与 `migration_key`，旧数据可映射、可去重、可跳过；字段通过适配层还原为现有 camelCase。
5. **性能**：列表索引覆盖筛选与排序；分页上限 50；避免全表扫描与大字段 Base64。
6. **可运维**：软删除、保留期、审计只读、备份与恢复路径明确。

### 2.3.2 模型实现

```plantuml
@startuml
skinparam backgroundColor #FFFFFF
skinparam classAttributeIconSize 0

class User {
  name : String
  sid : String
  class : String
  phone : String
  college : College
  verified : Boolean
  role : UserRole
  banned : Boolean
  credit : Integer
  bio : String
  avatar : String
  createdAt : DateTime
}

class Post {
  title : String
  content : String
  tags : String[]
  college : College
  images : String[]
  anonymous : Boolean
  isNotice : Boolean
  likeCount : Integer
  collectCount : Integer
  commentCount : Integer
  reportCount : Integer
  createdAt : DateTime
}

class Comment {
  content : String
  likeCount : Integer
  createdAt : DateTime
}

class Commission {
  orderNo : String
  title : String
  desc : String
  category : Category
  price : Money
  deadline : DateTime
  location : String
  bargainable : Boolean
  status : CommissionStatus
  frozen : Boolean
  frozenAmount : Money
  timeline : TimelineItem[]
  createdAt : DateTime
}

class Bid {
  quote : Money
  note : String
  status : BidStatus
  createdAt : DateTime
}

class Goods {
  orderNo : String
  title : String
  desc : String
  category : GoodsCategory
  quality : Quality
  price : Money
  origin : Money
  location : String
  contact : String
  status : GoodsStatus
  soldAt : DateTime
  createdAt : DateTime
}

class Want {
  note : String
  status : WantStatus
  createdAt : DateTime
}

class Notification {
  type : NotificationType
  content : String
  refType : String
  refId : String
  read : Boolean
  createdAt : DateTime
}

class Transaction {
  type : TransactionType
  amount : Money
  balanceAfter : Money
  orderNo : String
  createdAt : DateTime
}

class Review {
  score : Integer
  content : String
  createdAt : DateTime
}

class Report {
  targetType : String
  reason : String
  status : ReportStatus
  result : String
  createdAt : DateTime
  handledAt : DateTime
}

class AuditLog {
  action : String
  detail : String
  ip : String
  createdAt : DateTime
}

class Wallet {
  balance : Money
  frozen : Money
  updatedAt : DateTime
}

class Session {
  expiresAt : DateTime
  revoked : Boolean
  createdAt : DateTime
  lastUsedAt : DateTime
}

User "1" -- "0..*" Post : 发布
User "1" -- "0..*" Comment : 评论
User "1" -- "0..*" Commission : 发布委托
User "1" -- "0..*" Bid : 接单申请
User "1" -- "0..*" Goods : 出售
User "1" -- "0..*" Want : 想要
User "1" -- "0..*" Notification : 接收
User "1" -- "0..*" Review : 发出/收到
User "1" -- "0..*" Report : 举报
User "1" -- "1" Wallet : 持有
User "1" -- "0..*" Session : 登录
Post "1" -- "0..*" Comment : 包含
Comment "1" -- "0..*" Comment : 回复
Commission "1" -- "0..*" Bid : 收到
Commission "1" -- "0..*" Review : 评价
Goods "1" -- "0..*" Want : 收到
Transaction "0..*" -- "1" Commission : 关联
Transaction "0..*" -- "1" Goods : 关联
Report "0..*" -- "1" Post : 可指向
Report "0..*" -- "1" Comment : 可指向
Report "0..*" -- "1" Goods : 可指向
@enduml
```

类图只表达领域关系；`like/collect/follow/message` 等关系表在 2.3.3 说明，不放入领域类图以免污染领域语义。

### 2.3.3 表结构与 14 个领域对象映射

**核心表**

| 领域对象 | 表 | 关键字段（除主键与时间） | 与存量映射 |
|---|---|---|---|
| User | `profiles` | `auth_user_id, name, sid, class_name, phone, college_id, verified, role, banned, banned_reason, credit, bio, avatar_url, legacy_id` | `users` 的资料部分；`isAdmin→role`；`class→class_name` |
| User（凭证） | `auth.users` | 由 Supabase Auth 管理：合成邮箱、密码哈希、`app_metadata.role` | `users.password` 不再明文存储，迁移时重置/引导改密 |
| Post | `posts` | `author_id, title, content, tags, college_id, images, anonymous, is_notice, like_count, collect_count, comment_count, report_count, status, legacy_id, migration_key` | `posts`；`likes/collects` 数组拆表；计数保留为冗余列 |
| Comment | `comments` | `post_id, author_id, content, parent_id, like_count, status, legacy_id` | `comments`；`parentId→parent_id`；`likes` 拆表 |
| Commission | `commissions` | `order_no, publisher_id, title, description, category, price, deadline, location, bargainable, status, accepted_by, frozen, frozen_amount, collect_count, images, timeline, legacy_id` | `commissions`；`desc→description`；`timeline` 保留 JSONB |
| Bid | `bids` | `commission_id, user_id, quote, note, status, created_at` | `bids`；增加唯一与「一单一个选中」 |
| Goods | `goods` | `order_no, seller_id, title, description, category, quality, price, origin, location, contact, bargainable, status, buyer_id, sold_at, collect_count, images, legacy_id` | `goods`；`desc→description` |
| Want | `wants` | `goods_id, user_id, note, status, created_at` | `goodsWants`；表名统一为 `wants` |
| Notification | `notifications` | `user_id, type, content, ref_type, ref_id, is_read, dedupe_key, expires_at, created_at` | `notifications`；`read→is_read`；`ts→created_at` |
| Transaction | `transactions` | `type, ref_id, from_user, to_user, amount, balance_after, order_no, description, created_at` | `transactions`；`from/to→from_user/to_user` |
| Review | `reviews` | `commission_id, from_user, to_user, score, content, created_at` | `reviews`；`from/to` 改名；增加唯一 |
| Report | `reports` | `reporter_id, target_type, target_id, reason, status, result, handled_by, handled_at, created_at` | `reports`；补处理人与处理时间 |
| AuditLog | `audit_logs` | `action, detail, operator_id, target_type, target_id, ip, user_agent, created_at` | `auditLogs`；`operator→operator_id`；`ts→created_at`；只追加 |
| Wallet | `wallets` | `user_id, balance, frozen, version, updated_at` | `wallets`；增加非负约束与版本号 |
| Session | `sessions` | `user_id, refresh_token_hash, expires_at, revoked, ip, user_agent, created_at, last_used_at` | 新增；Supabase Auth 内部令牌表之外的业务留痕与吊销 |

**辅助表**

| 表 | 用途 | 关键约束 |
|---|---|---|
| `likes` | 帖子/评论点赞 | `unique(user_id,target_type,target_id)`；`target_type in (post,comment)` |
| `collections` | 帖子/委托/闲置收藏 | `unique(user_id,target_type,target_id)`；`target_type in (post,commission,goods)` |
| `follows` | 关注关系 | `unique(follower_id,followee_id)`；`check follower_id <> followee_id` |
| `messages` | 委托订单留言 | 仅委托双方可读写；`commission_id + created_at` 索引 |
| `colleges` | 学院字典 | `name` 唯一；只读 |
| `ai_knowledge` | AI 本地知识库 | `keywords text[]`；管理员可维护 |
| `migration_runs` | 迁移批次幂等 | `unique(user_id,migrate_id)`；保存结果摘要 |
| `legacy_map` | 旧 ID → 新 ID | `unique(user_id,entity,legacy_id)` |
| `login_attempts` | 登录失败锁定 | `user_key + ip` 维度；`locked_until` |
| `idempotency_keys` | 写接口幂等 | `unique(key)`；保存响应摘要与过期时间 |
| `notification_outbox` | 通知失败重试 | 状态、重试次数、下次重试时间 |
| `feature_flags` | 种子/邀请码/充值开关 | 仅管理员可改；前端只读 |

**存储对象**

- 桶 `campus-media`：路径 `post/{userId}/{postId}/{uuid}.webp`、`goods/{userId}/{goodsId}/{uuid}.webp`、`avatar/{userId}.webp`。
- 公开读；写仅本人；单文件 ≤5MB；MIME 限 `image/jpeg,image/png,image/webp`；前端压缩到长边 1600px、质量 0.82。
- 旧 Base64 图片迁移时上传后替换为 URL；失败则保留原值到 `legacy_images` 字段并记录告警。
### 2.3.4 索引、唯一约束与外键

| 表 | 主键/外键 | 唯一约束 | 索引 | 检查约束 |
|---|---|---|---|---|
| `profiles` | PK `id`；FK `auth.users(id)` | `sid`；`legacy_id`（按需） | `(role)`、`(banned)`、`(college_id)` | `sid` 8–12 位数字或 `admin`；`credit between 0 and 100` |
| `posts` | PK `id`；FK `author_id→profiles`、`college_id→colleges` | `legacy_id` 可空唯一 | `(created_at desc)`、`(college_id,created_at desc)`、GIN`(tags)`、`(author_id,created_at desc)` | `title 1..100`、`content 1..5000`、计数 ≥0 |
| `comments` | PK `id`；FK `post_id→posts`、`author_id`、`parent_id→comments` | — | `(post_id,created_at)`、`(parent_id)` | `content 1..500` |
| `likes` | PK `id`；FK `user_id` | `(user_id,target_type,target_id)` | `(target_type,target_id)` | `target_type in ('post','comment')` |
| `collections` | PK `id`；FK `user_id` | `(user_id,target_type,target_id)` | `(target_type,target_id)`、`(user_id,created_at desc)` | `target_type in ('post','commission','goods')` |
| `follows` | PK `id`；FK 双方 | `(follower_id,followee_id)` | `(followee_id)` | 不能自关注 |
| `commissions` | PK `id`；FK `publisher_id`、`accepted_by` | `order_no`；`legacy_id` 可空唯一 | `(status,deadline)`、`(category,status,created_at desc)`、`(publisher_id,created_at desc)`、`(accepted_by,created_at desc)` | `price>0`、`frozen_amount>=0`、状态枚举、`frozen=true → frozen_amount>0` |
| `bids` | PK `id`；FK `commission_id`、`user_id` | `(commission_id,user_id)`；部分唯一 `(commission_id) where status='选中'` | `(commission_id,status)`、`(user_id)` | `quote>0`、状态枚举 |
| `goods` | PK `id`；FK `seller_id`、`buyer_id` | `order_no`；`legacy_id` 可空唯一 | `(status,created_at desc)`、`(category,status)`、`(seller_id,created_at desc)`、`(buyer_id)` | `price>0`、`origin>=0`、状态枚举 |
| `wants` | PK `id`；FK `goods_id`、`user_id` | 部分唯一 `(goods_id,user_id) where status='待处理'` | `(goods_id,status)`、`(user_id,created_at desc)` | 状态枚举 |
| `notifications` | PK `id`；FK `user_id` | `dedupe_key` 可空唯一 | `(user_id,is_read,created_at desc)`、`(ref_type,ref_id)` | 类型枚举 |
| `transactions` | PK `id`；FK `from_user/to_user` 可空 | `(order_no,type,from_user,to_user)` | `(order_no)`、`(from_user,created_at desc)`、`(to_user,created_at desc)` | `amount>0`、`balance_after>=0` |
| `reviews` | PK `id`；FK `commission_id`、双方 | `(commission_id,from_user)` | `(to_user,created_at desc)` | `score between 1 and 5` |
| `reports` | PK `id`；FK `reporter_id`、`handled_by` | — | `(status,created_at desc)`、`(target_type,target_id)` | 目标类型枚举 |
| `audit_logs` | PK `id`；FK `operator_id` 可空 | — | `(created_at desc)`、`(operator_id,created_at desc)` | 只追加 |
| `wallets` | PK `user_id` | — | — | `balance>=0`、`frozen>=0` |
| `sessions` | PK `id`；FK `user_id` | — | `(user_id,revoked)`、`(expires_at)` | `expires_at>created_at` |
| `messages` | PK `id`；FK `commission_id`、`sender_id` | — | `(commission_id,created_at)` | 内容 1..1000 |
| `migration_runs` | PK `id`；FK `user_id` | `(user_id,migrate_id)` | `(user_id,created_at desc)` | 状态枚举 |
| `legacy_map` | PK `id`；FK `user_id` | `(user_id,entity,legacy_id)` | `(user_id,entity)` | — |

外键删除策略：

- 用户删除：`profiles` 默认 `ON DELETE RESTRICT`；管理员先软删除本人内容，再删除账号；匿名内容可保留但 `author_id` 置空需单独合规评审。
- 帖子删除：`comments`、`likes` 级联；收藏、通知引用不级联，读取时判空并提示「内容已删除」。
- 委托/闲置：不物理删除，使用 `status` 软删除；外键 `RESTRICT` 保护历史流水。

### 2.3.5 行级权限（RLS）策略

**基础函数**

| 函数 | 作用 | 说明 |
|---|---|---|
| `is_admin()` | 判断当前 JWT 是否管理员 | 读取 `auth.jwt()->'app_metadata'->>'role'='admin'`；`SECURITY DEFINER STABLE`，固定 `search_path` |
| `is_verified()` | 判断当前用户已实名且未禁言 | 查 `profiles` 本人行；用于写策略 |
| `is_participant(commission_id)` | 判断是否委托发布人或接单人 | 用于留言/评价 |
| `is_trade_party(goods_id)` | 判断是否卖家或买家 | 用于联系方式可见性 |
| `public_profiles` | 脱敏用户视图 | 学号/手机号掩码；不含 `role/banned` 等敏感字段 |

**策略矩阵**

| 表 | 匿名/游客 | 登录用户 | 资源归属 | 管理员 | 写入口 |
|---|---|---|---|---|---|
| `profiles` | 只能读 `public_profiles` | 读 `public_profiles`；读本人完整行 | 本人可改 `name,class_name,phone,bio,avatar_url,college_id` | 读全部；改角色/禁言/信用仅 RPC | 资料 `PATCH /users/me`；角色走脚本 |
| `posts` | 读 `status='active'`；匿名帖作者为空 | 同上，额外 `likedByMe/collectedByMe` | 作者可更新/软删除 | 全部；追溯走 RPC | 发帖 Edge Function；作者删除 RPC |
| `comments` | 读 `status='active'` | 读；实名可写 | 作者可删 | 全部 | 发表/删除 RPC |
| `likes` | 无 | 读本人行；计数从帖子读 | 只能增删本人 | 全部只读 | RPC/Edge |
| `collections` | 无 | 读本人行 | 只能增删本人 | 全部只读 | RPC/Edge |
| `follows` | 无 | 读本人关注/粉丝 | 只能增删本人 | 全部只读 | RPC/Edge |
| `commissions` | 读未删除的公开字段 | 读公开字段 | 发布人可取消；接单人可推进状态 | 全部 | 发布/状态/选定 RPC |
| `bids` | 无 | 发布人读全部；接单人读本人 | 本人申请只读 | 全部 | 申请/选定 RPC |
| `messages` | 无 | 仅委托双方 | 双方可写 | 只读（审计） | RPC |
| `goods` | 读公开字段；`contact` 为空 | 读公开字段；交易双方读 `contact` | 卖家可编辑/上下架 | 全部/下架 | 发布/编辑/支付 RPC |
| `wants` | 无 | 买家读本人；卖家读本人物品 | 卖家可接受/拒绝 | 全部 | RPC |
| `notifications` | 无 | 只能读本人 | 本人可标记已读 | 全部只读 | RPC/Edge |
| `transactions` | 无 | 只能读 `from_user` 或 `to_user` 本人 | — | 全部只读 | 仅事务函数插入 |
| `reviews` | 读公开评价 | 读公开评价 | 委托双方可提交一次 | 全部 | 评价 RPC |
| `reports` | 无 | 可插入本人举报 | 本人可读自己提交 | 全部/处理 | 举报 Edge；处理 RPC |
| `audit_logs` | 无 | 无 | 无 | 只读 | 仅函数/service_role 插入 |
| `wallets` | 无 | 只能读本人 | — | 全部只读 | 仅事务函数更新 |
| `sessions` | 无 | 只能读本人 | 本人可吊销 | 全部只读 | Auth/Edge |
| `colleges/ai_knowledge` | 读 | 读 | — | 可维护 | 管理端 |
| `migration_runs/legacy_map` | 无 | 只能读写本人 | — | 只读 | 迁移 Edge |

**实施原则**

1. **默认拒绝**：所有表先 `ENABLE ROW LEVEL SECURITY`，未显式策略即拒绝；`REVOKE ALL` 后再按需 `GRANT SELECT/INSERT`。
2. **写操作不直接开放**：除 `reports` 等简单插入外，业务写全部经 Edge Function 或 `SECURITY DEFINER` RPC；表级只授予 `SELECT`，避免前端绕过状态机。
3. **匿名保护**：公开视图 `post_feed` 在 `anonymous=true` 且非作者/非管理员时输出 `author_id=null`、`author_name='匿名用户'`；任何列表/详情/搜索/通知接口不得返回真实作者。
4. **脱敏视图**：`public_profiles` 对非本人输出 `sid` 中间掩码、`phone` 中间四位掩码；管理员通过 `admin_user_detail` RPC 获取完整值并写审计。
5. **审计不可篡改**：`audit_logs` 只授予 `SELECT` 给管理员、`INSERT` 给函数；撤销 `UPDATE/DELETE`，并用触发器阻止修改。
6. **函数安全**：所有 `SECURITY DEFINER` 函数固定 `search_path=public,pg_temp`，显式校验 `auth.uid()`，并对 `anon` 撤销执行权限。

### 2.3.6 生命周期、软删除与保留

| 对象 | 生命周期 | 删除策略 | 保留期 |
|---|---|---|---|
| 帖子/评论 | 创建→可见→软删除 | `status='deleted'`，保留作者与审计 | 长期，管理员可恢复 |
| 委托 | 状态机→终态 | 终态不物理删除；管理员可隐藏 | 长期 |
| 闲置 | 在售→预订→售出/下架 | 售出后只读；下架可重新上架 | 长期 |
| 通知 | 生成→已读 | 90 天后清理 | 90 天 |
| 审计日志 | 只追加 | 180 天后归档/清理 | 180 天 |
| 交易流水 | 只追加 | 不删除 | 长期 |
| 登录尝试 | 滚动窗口 | 30 天后清理 | 30 天 |
| 幂等键 | 24 小时 | 过期清理 | 24 小时 |
| 迁移批次 | 一次性 | 保留结果摘要 | 长期（不含原始快照） |
## 2.4 前端改造方案

### 2.4.1 改造原则

1. **UI 零重写**：不改 HTML 结构、CSS 变量、卡片/标签/按钮类名；只改数据获取与事件处理。
2. **签名兼容**：`S.*` 方法名、返回结构（`{ok,msg,user,comm,goods}`）保持不变；同步读改为异步写，页面只加 `await`。
3. **单一出网口**：所有请求经 `api.js`；页面、`service.js`、`admin.js` 不得直接 `fetch`。
4. **同步快照**：`S.Auth.current()`、`S.User.get()`、`S.Notif.unreadCount()` 等渲染期高频调用继续同步，读内存缓存；缓存由 API 响应与水合流程填充。
5. **渐进降级**：每个读接口失败可回退缓存；每个写接口失败明确提示，不静默成功。

### 2.4.2 新增文件与加载顺序

| 文件 | 类型 | 作用 | 是否可缺省 |
|---|---|---|---|
| `js/config.js` | 新增 | 环境、API 基址、anon key、功能开关 | 不可缺省；缺失则进入只读降级 |
| `js/api.js` | 新增 | 传输、鉴权、刷新、重试、缓存、错误码 | 不可缺省 |
| `js/store.js` | 重写 | 内存缓存 + 只读快照 + 旧库读取 | 不可缺省 |
| `js/service.js` | 重写 | 业务门面，异步 API + 缓存回填 | 不可缺省 |
| `js/session.js` | 可选新增 | `Sess` 会话快照与多标签同步 | 可并入 `api.js`，推荐独立便于测试 |

加载顺序（前台与后台一致）：`utils.js` → `config.js` → `api.js` → `session.js` → `store.js` → `service.js` → `ai.js` → `router.js` → `components.js` → 页面 → `app.js`/`admin.js`。

`config.js` 字段：

| 字段 | 示例 | 说明 |
|---|---|---|
| `env` | `prod`/`dev` | 决定默认 API 与日志 |
| `apiBase` | `https://<ref>.supabase.co` 或 Worker 地址 | 业务 API 根地址 |
| `supabaseUrl` | 同上 | Auth/Storage 使用 |
| `supabaseAnonKey` | 公开 anon key | 仅能触发 RLS 允许操作 |
| `functionsBase` | `https://<ref>.supabase.co/functions/v1` | Edge Functions 根地址 |
| `features` | `{write:true,ai:false,upload:true,invite:false}` | 灰度与降级开关 |
| `pollInterval` | `30000` | 通知轮询间隔 |
| `cacheTTL` | `{list:60,detail:120,dict:86400}` | 缓存秒数 |

环境切换不修改业务代码：`config.js` 读取 `location.hostname`，`localhost/127.0.0.1` 用 dev 配置，`*.github.io` 用 prod 配置；两套 Supabase 项目数据隔离（REQ-DEP-05）。

### 2.4.3 数据流与缓存模型

**启动水合**

1. `app.js` 读取配置；`apiBase` 为空 → 设置 `App.mode='degraded'`，从 `campushub_cache_v2` 恢复只读快照，渲染列表并显示横幅。
2. 调用 `GET /api/health`；失败进入降级，不阻塞页面。
3. 从 localStorage 读取会话快照（access/refresh token + 用户摘要），调用 `GET /api/users/me` 校验；成功写入 `Sess.user`，失败尝试刷新，仍失败则清空并保持游客。
4. 预取字典 `colleges`、当前用户 `wallet`、`unreadCount`；写入 `Store` 缓存。
5. `Router.start()`；页面渲染时同步读缓存，列表/详情用 `await` 拉取最新数据。

**读写路径**

```plantuml
@startuml
skinparam backgroundColor #FFFFFF
actor "页面" as Page
participant "service.js\nS.*" as Svc
participant "api.js" as API
participant "store.js\n内存缓存" as Cache
participant "后端 API" as Backend
database "localStorage\n快照(只读)" as LS

Page -> Svc : await S.Post.list(filter)
Svc -> Cache : 读缓存（可先渲染）
Svc -> API : GET /api/posts
API -> Backend : Bearer + 查询
Backend --> API : 列表 + 分页
API -> Cache : 规范化后写入
API --> Svc : 数据
Svc --> Page : 返回并重渲染
Page -> Svc : await S.Post.like(id)
Svc -> Cache : 乐观更新 +1
Svc -> API : POST /posts/{id}/like
alt 成功
  API -> Cache : 用服务端计数校准
else 失败
  API -> Cache : 回滚乐观更新
  API --> Svc : 错误码
  Svc --> Page : {ok:false,msg}
end
@enduml
```

**缓存分层**

| 层 | 内容 | 生命周期 | 用途 |
|---|---|---|---|
| `Sess` | 当前用户、角色、unreadCount、mode | 内存；刷新页面从快照恢复 | 同步渲染、路由守卫 |
| `Store` 内存表 | `users/posts/commissions/goods/...` 的已知对象 | 页面会话期 | `S.User.get`、AI 卡片、详情首屏 |
| `api` GET 缓存 | 路径+参数+用户维度的响应 | TTL 60–120s | 快速回显、弱网 |
| localStorage 快照 | 最近列表/详情/字典，按用户隔离 | 跨刷新，最多 4MB | 降级只读 |
| 旧库 `campushub_db_v1` | 旧版全量数据 | 只读，迁移后保留 | 迁移来源，不参与运行时读写 |

### 2.4.4 `store.js` / `service.js` 改造

**`store.js` 新职责**

| 旧能力 | 新实现 |
|---|---|
| `load/save/reset` 整库 JSON | `hydrate(tables)` 合并 API 数据；`snapshot()/restore()` 读写只读快照；`reset()` 仅清缓存，不再生成种子 |
| `all/find/findIdx/where` | 保留，读内存表；表名映射见 2.4.6 |
| `insert/update/remove` | 改为内部 `upsert/removeLocal`，仅供 `service.js` 回填；页面禁止调用 |
| `setSession/getSession/clearSession` | 迁移到 `Sess`；旧键 `campushub_session` 仅用于一次性迁移提示 |
| `audit` | 不再本地写审计；审计由服务端记录 |
| `seed` | 移到 `supabase/seed.sql` 与管理端初始化接口 |

**`service.js` 方法映射**

| 方法组 | 旧行为 | 新行为 | 页面改动 |
|---|---|---|---|
| `S.Auth.login/register/logout` | 同步比对/写 uid | 异步调 API；成功写 `Sess`；返回 `{ok,user}` | `await` + 失败提示 |
| `S.Auth.current` | 同步读 localStorage | **保持同步**，返回 `Sess.user` | 无 |
| `S.User.get` | 同步查表 | **保持同步**，读缓存；API 响应内嵌作者摘要 | 无 |
| `S.User.load/update/verify/follow` | 同步改数组 | 异步 API + 缓存回填；`follow` 幂等 | `await` |
| `S.Post.list` | 同步全量过滤 | 异步分页查询；返回数组 + `page` 附加到 `S.lastPage` | `await`；分页改为 `Components.paged` 增量 |
| `S.Post.get` | 同步查表 | **保持同步**读缓存；新增 `S.Post.load(id)` 异步拉详情 | 详情改 `load` |
| `S.Post.create/like/collect/report/remove` | 同步写 | 异步；点赞/收藏乐观更新；返回结构兼容 | `await` |
| `S.Comment.list/create/like` | 同步 | `list` 异步；`create/like` 异步 | `await` |
| `S.Comm.list/get/bids/messages` | 同步 | `list/bids/messages` 异步；`get` 同步读缓存，新增 `load` | 详情/列表 `await` |
| `S.Comm.create/bid/acceptBid/changeStatus/collect/sendMsg/review` | 同步 | 异步；`acceptBid` 带幂等键；返回 `{ok,msg,wallet}` | `await` |
| `S.Goods.list/get/wants` | 同步 | `list/wants` 异步；`get` 同步 + `load` | `await` |
| `S.Goods.create/update/offshelf/onshelf/collect/want/acceptWant/rejectWant/pay/report` | 同步 | 异步；`pay` 幂等；失败不改缓存 | `await` |
| `S.Notif.list/read/readAll` | 同步 | `list` 异步；`read/readAll` 异步；`unreadCount` 同步读 `Sess` | 通知页 `await` |
| `S.Wallet.get/txs` | 同步 | `get` 同步读缓存；新增 `load`；`txs` 异步 | 钱包页 `await` |
| `S.Collect.list` | 同步 | 异步 `GET /users/me/collections` | 收藏页 `await` |
| `S.Report.list/handle` | 同步 | 异步管理端接口 | 后台 `await` |
| `S.Admin.*` | 同步统计 | 异步管理端接口；统计由 SQL 返回 | 后台 `await` |
| `S.Search.all` | 同步 | 异步四类分组查询 | 搜索页 `await` |

**「我的」页面接口映射**（作为 API-10/20/29 的 me 子资源扩展，不新增编号）

| 页面 | 接口 |
|---|---|
| `/mine` | `GET /api/users/me`（含 `stats`）+ `GET /api/wallet/me` |
| `/mine/profile` | `PATCH /api/users/me` |
| `/mine/verify` | `POST /api/users/me/verify` |
| `/mine/follows` / `fans` | `GET /api/users/me/follows` / `fans` |
| `/mine/likes` | `GET /api/users/me/likes` |
| `/mine/discuss` | `GET /api/users/me/discussions` |
| `/mine/collect` | `GET /api/users/me/collections?type=post\|commission\|goods` |
| `/mine/commission/:tab` | `GET /api/commissions?publisher=me` / `acceptedBy=me` / `collectedBy=me` |
| `/mine/goods/:tab` | `GET /api/goods?seller=me` / `buyer=me` / `wanted=me` / `collectedBy=me` |
| `/mine/wallet` | `GET /api/wallet/me` + `GET /api/wallet/me/transactions` |
| `/notifications` | `GET /api/notifications` + `PATCH /api/notifications/{id}/read` |

### 2.4.5 路由与页面最小改动点

**`router.js`**

1. `render` 支持处理器返回 Promise：先渲染 `Components.loadingState()`，`await` 后替换；捕获异常展示现有错误空态。
2. 增加 `Router.before(fn)` 全局守卫；`app.js` 注册登录守卫与管理端守卫，不改变现有路由表。
3. `Router.go/back/current` 保持不变；hash 路由在 GitHub Pages 子路径下无需 404 兜底（REQ-NFR-22）。

**`app.js`**

1. 启动改为异步 `bootstrap()`：配置检查 → 健康检查 → 会话恢复 → 字典/钱包预取 → `Router.start()`。
2. `requireLogin` 改为读 `Sess.user`；未登录仍写 `sessionStorage.after_login`，登录页回跳逻辑不变。
3. 新增 `startUnreadPolling()`：页面可见时每 30s 调 `S.Notif.refreshUnread()`；`visibilitychange` 暂停/恢复。
4. 新增降级横幅注入：仅在 `Sess.mode!=='online'` 时插入顶部提示，使用现有 `.card` 视觉，不新增全紫按钮。

**页面改动清单**

| 文件 | 改动点 | 预计改动量 |
|---|---|---|
| `js/pages/forum.js` | `list/detail/newPost` 改 `async`；`S.Post.list/load/create`、`S.Comment.list/create/like` 加 `await`；详情用 `p.likedByMe/p.collectedByMe` 替代数组 `includes`；计数用 `p.likeCount/p.collectCount` | 约 25 行 |
| `js/pages/commission.js` | 列表/详情/发布与 10 个写操作加 `await`；详情 `bids/messages/reviews` 由服务端一次返回或并行加载；`_report` 改为 `S.Report.create`；收藏用 `c.collectedByMe` | 约 35 行 |
| `js/pages/goods.js` | 列表/详情/发布与支付、想要、上下架、编辑加 `await`；`_acceptWant` 不再依赖 `Store.find('goodsWants')`，用接口返回的 `goodsId`；收藏用 `g.collectedByMe` | 约 30 行 |
| `js/pages/mine.js` | 六类「我的」数据改对应 me 子资源；资料/实名/钱包/通知加 `await`；移除 `Store.reset()` 演示重置或改为管理员专用 | 约 45 行 |
| `js/pages/auth.js` | 登录/注册改 `await`；移除演示账号密码预填；保留回跳 | 约 10 行 |
| `js/components.js` | `bell` 读 `Sess.unreadCount`；`postItem` 用 `likeCount/collectCount`；AI 卡片继续用缓存 `S.*.get`；`aiSend` 可选改为异步调 `/api/ai/chat`，失败回落 `AI.chat` | 约 20 行 |
| `js/admin.js` | 六个视图全部 `async`；登录改 `S.Auth.login` + 角色校验；移除默认账号密码提示；操作后 `await` 再刷新 | 约 60 行 |
| `index.html`/`admin.html` | 插入 `config.js`、`api.js`、`session.js` 脚本；其余顺序不变 | 每文件 3 行 |
| `css/style.css`/`pages.css` | 仅追加降级横幅与加载态的少量样式，复用现有变量 | 约 10 行 |

**不改的部分**：路由路径、页面 HTML 结构、卡片类名、胶囊筛选条、状态标签、AI 面板结构、后台表格结构、`U.*` 工具函数。

### 2.4.6 字段适配层（服务端 → 页面现有字段）

`api.js` 在返回前统一做一次 DTO 映射，避免页面大面积改名。

| 服务端字段 | 页面字段 | 说明 |
|---|---|---|
| `author_id` | `authorId` | 匿名帖为 `null`，同时 `anonymous=true` |
| `description` | `desc` | 委托/闲置共用 |
| `class_name` | `class` | 用户 |
| `created_at/updated_at` | `createdAt/updatedAt` | ISO → 毫秒 |
| `like_count/collect_count/comment_count/report_count` | `likeCount/collectCount/commentCount/reportCount` | 页面计数改用这些字段 |
| `liked_by_me/collected_by_me` | `likedByMe/collectedByMe` | 替代 `likes.includes(uid)` |
| `accepted_by/frozen_amount` | `acceptedBy/frozenAmount` | 委托 |
| `order_no` | `orderNo` | 委托/闲置/流水 |
| `parent_id/post_id` | `parentId/postId` | 评论 |
| `from_user/to_user` | `from/to` | 流水/评价 |
| `is_read` | `read` | 通知 |
| `seller_id/buyer_id` | `sellerId/buyerId` | 闲置 |
| `ref_type/ref_id` | `refType/refId` | 通知 |
| `goodsWants` | `wants` | `Store` 表名别名 |
| `author`/`publisher`/`seller` | 同名对象 | API 内嵌摘要，供 `S.User.get` 同步读 |

兼容策略：`api.js` 返回的帖子对象同时提供 `likes`/`collects` 的「兼容数组」——仅包含当前用户 ID（如果已点赞/收藏），长度不代表真实计数；页面计数必须改用 `likeCount/collectCount`。这样 `includes(uid)` 的旧代码在过渡期仍可工作，但设计上要求逐步替换为布尔字段。

### 2.4.7 离线降级、缓存与乐观更新

1. **降级触发**：`apiBase` 为空、`/api/health` 失败、连续 3 次请求失败、浏览器离线；进入后写按钮统一加 `disabled` 并提示「当前只读」。
2. **只读展示**：从 `campushub_cache_v2` 恢复最近列表/详情；不展示过期敏感信息（手机号/学号仍脱敏）。
3. **重试**：超时/5xx 重试 2 次，指数退避 300ms/900ms；401 先刷新再重放一次；403/409 不重试。
4. **乐观更新**：仅点赞、收藏、通知已读；失败回滚缓存并 Toast 提示；订单/支付/选定/评价不做乐观更新。
5. **缓存失效**：写成功后失效关联键；委托状态变更同时失效列表、详情、钱包、通知；闲置支付同时失效商品、钱包、流水、通知。
6. **多标签**：`storage` 事件同步登出/登录态；一个标签登出，其他标签清空 `Sess` 并跳登录。

### 2.4.8 视觉与交互不变约束

- 背景保持 `#f7f6f9`，卡片保持白底、16px 圆角、16px 内边距、12px 下边距、`0 2px 8px rgba(0,0,0,.06)` 阴影。
- 主色保持 `#7b61ff`，悬停 `#6b55e0`；不新增「默认全紫色按钮」，操作按钮继续使用 `btn-line`/`btn-ghost`/`btn-danger` 的既有搭配。
- 胶囊标签保持 `#f5f5f7` 未选中、`#7b61ff` 选中、999px 圆角、5px 12px 内边距、12px 字号。
- 新增的降级横幅、加载态、错误提示复用现有 `.card`、`.toast`、`.empty`、`.status` 类，不引入新设计语言。
- 375px 宽度下无横向滚动；底部 TabBar、AI 悬浮球位置不变。

### 2.4.9 后台 `admin.js` 改造

1. 登录页去掉 `admin/admin123` 预填与提示；改为学号/密码输入，调用 `S.Auth.login` 后校验 `user.role==='admin'`。
2. 六个视图改为 `async`：`S.Admin.stats/content/users/orders/reports/logs` 全部走 `/api/admin/*`；操作按钮 `await` 后重新拉取当前视图。
3. 内容审计的匿名追溯由 `GET /api/admin/content?trace=1` 或专用 RPC 返回真实作者，服务端写审计；前端只展示结果。
4. 管理员令牌过期：`api.js` 刷新失败 → 清空 `Sess` → 后台登录页；保留当前菜单状态。
5. 后台路由守卫：`admin.html` 启动即校验角色；非管理员显示登录页并提示「仅管理员可进入」，不加载任何管理数据。

## 2.5 鉴权与会话

### 2.5.1 身份模型

| 身份 | 凭证 | 角色 | 能力 |
|---|---|---|---|
| 游客 | 无 | `anon` | 浏览公开列表/详情/搜索/他人主页 |
| 普通用户 | 学号 + 密码 | `authenticated`，`role=user` | 登录后读写；实名后可发帖/接单/预订/支付 |
| 管理员 | 学号 + 密码 | `authenticated`，`app_metadata.role=admin` | 后台全部能力；实名豁免；可追溯匿名 |

学号不直接作为 Auth 邮箱时，统一映射为 `<sid>@campus.local`；该映射只存在于服务端。Supabase Auth 负责密码哈希（bcrypt）、令牌签发与刷新令牌轮换，业务库不保存明文或可逆密码。

### 2.5.2 会话结构

`Sess` 是渲染期同步快照，字段如下：

| 字段 | 说明 |
|---|---|
| `user` | 当前用户摘要：`id,name,sidMasked,phoneMasked,role,verified,banned,credit,avatar,college` |
| `accessToken` | 短期访问令牌，仅内存 + 加密/普通快照 |
| `refreshToken` | 刷新令牌，仅内存 + localStorage 快照 |
| `expiresAt` | access token 过期时间（毫秒） |
| `unreadCount` | 通知未读数，轮询更新 |
| `mode` | `online` / `degraded` / `offline` |
| `lastLoginAt` | 最近登录时间，用于提示 |

持久化键：`campushub_session_v2`（含 token 与用户摘要）；旧键 `campushub_session` 只用于迁移提示与一次性登出清理。刷新页面时先用快照恢复 UI，再异步校验 `/api/users/me`；校验失败则尝试刷新令牌，仍失败则清空并保持游客。

### 2.5.3 登录、刷新、登出时序

| 场景 | 前端行为 | 服务端行为 | 失败处理 |
|---|---|---|---|
| 注册 | `S.Auth.register` → 写 `Sess` → 回跳 | 创建 Auth 用户 + 资料 + 钱包；写审计 | 字段错误定位；学号重复提示 |
| 登录 | `S.Auth.login` → 写 `Sess` → 回跳 | 检查禁言/锁定 → Auth 校验 → 双令牌 | 401 统一提示；429 显示锁定剩余 |
| 刷新 | 401 `TOKEN_EXPIRED` → 单飞刷新 → 重放一次 | Auth 轮换 refresh token | 刷新失败清会话 → 登录页 |
| 登出 | 清 `Sess` + 快照 → 登录页 | 吊销当前 refresh token；`sessions.revoked=true` | 网络失败也本地登出 |
| 多标签登出 | `storage` 事件监听 | — | 其他标签同步清空并跳登录 |

令牌 TTL 建议：access 1 小时、refresh 30 天；管理员后台可缩短为 access 30 分钟。刷新采用单飞锁：同一时刻只发一个刷新请求，其余请求排队等待结果，避免令牌轮换竞态。

### 2.5.4 角色判定与路由守卫

**服务端（唯一安全边界）**

1. `app_metadata.role='admin'` 写入 JWT；用户无法通过 `PATCH /users/me` 修改。
2. 所有 `/api/admin/*` 在 Edge Function/RPC 首行校验 `is_admin()`，非管理员返回 403（REQ-AUTH-14）。
3. 资源归属校验：帖子作者、委托发布人/接单人、商品卖家/买家、通知接收人；不依赖前端隐藏按钮（REQ-NFR-12）。
4. 禁言在登录与每个写接口双重校验；已登录后被禁言，下一次写操作返回 `ACCOUNT_BANNED`。

**前端（仅体验，不作为安全边界）**

| 路由 | 守卫 | 未满足时行为 |
|---|---|---|
| `/login`、`/register` | 已登录则跳 `/forum` | 保持现有逻辑 |
| `/forum`、`/commission`、`/goods`、`/user/:id`、`/search` | 无 | 游客可浏览 |
| `/forum/new`、`/commission/new`、`/goods/new` | 登录 | 记录 `after_login`，跳登录 |
| `/mine/*`、`/notifications` | 登录 | 同上 |
| `/mine/verify`、发帖/接单/预订/支付按钮 | 登录 + 实名 | 提示「请先完成实名认证」 |
| `admin.html` | 登录 + `role=admin` | 显示后台登录页；非管理员提示后清会话 |

`S.Auth.current()` 继续同步返回 `Sess.user`，因此 `app.js` 的 `requireLogin` 只需替换数据来源，不必改为异步。`admin.js` 启动时读取 `Sess.user.role` 决定是否渲染后台布局；服务端仍会二次校验。

### 2.5.5 安全存储与 XSS 约束

1. 不使用 Cookie 会话：GitHub Pages 与 API 跨站，Bearer 头更稳定（spec 8.3 推荐）。
2. token 存 localStorage 存在 XSS 读取风险；缓解措施：所有输出经 `U.esc`、禁止第三方脚本、配置 CSP、依赖最小化、令牌短 TTL、刷新令牌轮换、异常登录审计。
3. 若后续要求更高安全等级，可改为「refresh token 存 httpOnly Cookie + access token 仅内存」，需要自定义域名同站部署与 SameSite 配置；当前演示阶段不引入。
4. 任何日志、错误响应、前端产物不得出现明文密码、service_role key、AI key（REQ-NFR-11/16）。
5. 管理员初始密码不写在 `admin.js`；首次登录强制修改密码（可选增强）。

### 2.5.6 账号状态与风控

| 状态 | 触发 | 行为 |
|---|---|---|
| 未实名 | 注册默认 | 可浏览、点赞、收藏、关注；不可发帖/评论/接单/预订/支付 |
| 禁言 | 管理员操作 | 拒绝登录前台；已登录会话写操作 403；浏览保留 |
| 锁定 | 连续 5 次密码错误 | 锁定 15 分钟；返回剩余时间；写审计 |
| 管理员 | 初始化脚本 | 后台能力；实名豁免；匿名追溯写审计 |
| 注销/删除 | 合规流程 | 软删除内容、匿名化身份、保留交易与审计必要的不可变记录 |

## 2.6 旧 localStorage 数据迁移方案

### 2.6.1 迁移原则

1. **手动确认**：首次登录检测到 `campushub_db_v1` 时弹出导入提示；用户可「导入」「稍后」「不再提示」（REQ-MIG-01）。
2. **仅迁移本人数据**：旧库可能包含 8 个演示用户；只迁移当前登录用户 ID 对应的帖子、评论、委托、申请、闲置、想要、点赞、收藏、评价、通知；其他用户数据不迁移，避免隐私与归属混乱。
3. **幂等**：`migrateId = 用户 ID + 旧库哈希 + schema 版本`；服务端 `migration_runs(user_id,migrate_id)` 唯一，重复请求返回上次结果（REQ-MIG-03）。
4. **可跳过**：不导入、清空提示标记后不再打扰；云端为空账号，用户可正常使用。
5. **不删除本地**：迁移前复制 `campushub_db_v1_backup_<timestamp>`；迁移失败保留原库（REQ-MIG-04）。
6. **不做双向同步**：云端是唯一权威源；本地只读快照不回写（REQ-MIG-09）。

### 2.6.2 迁移流程

```plantuml
@startuml
skinparam backgroundColor #FFFFFF
actor "用户" as U
participant "前端迁移向导" as F
participant "migration Edge" as E
database "PostgreSQL" as D
database "localStorage" as LS

U -> F : 首次登录
F -> LS : 检测 campushub_db_v1
F --> U : 弹窗「发现本地数据，是否导入云端？」
alt 选择跳过
  F -> LS : 写 campushub_migrated_v2=skipped
else 选择导入
  F -> LS : 复制 backup 快照
  F -> F : 计算 migrateId 与归属清单
  F -> E : POST /api/migrations/local
  E -> D : 查 migration_runs 幂等
  alt 已导入
    E --> F : 返回上次结果
  else 首次
    E -> D : 逐类 upsert（legacy_map 去重）
    E -> D : 写 migration_runs 结果摘要
    E --> F : imported/failed/skipped
  end
  F -> LS : 成功后写 campushub_migrated_v2=done
  F --> U : 展示导入结果与失败项
end
@enduml
```

### 2.6.3 导入顺序与去重规则

| 顺序 | 实体 | 归属判定 | 去重键 | 备注 |
|---|---|---|---|---|
| 1 | 用户资料 | 当前 `campushub_session` 对应 uid | `legacy_id` | 只补资料，不迁移密码；密码由当前账号决定 |
| 2 | 帖子 | `authorId=当前用户` | `user_id + entity + legacy_id` | 匿名帖保留 `anonymous` 与真实作者 |
| 3 | 评论 | `authorId=当前用户` | 同上 | 父评论未迁移则 `parent_id=null` 并记 skipped |
| 4 | 委托 | `publisherId=当前用户` 或 `acceptedBy=当前用户` | 同上 | 作为接单人的委托只补参与关系，不改发布人 |
| 5 | 接单申请 | `userId=当前用户` 或所属委托为本人发布 | 同上 | 同一委托同一用户唯一 |
| 6 | 闲置 | `sellerId=当前用户` 或 `buyerId=当前用户` | 同上 | `contact` 仅本人可见 |
| 7 | 想要 | `userId=当前用户` 或所属物品为本人发布 | 同上 | 保留状态 |
| 8 | 点赞/收藏/关注 | `userId=当前用户` | 唯一约束天然去重 | 目标不存在则 skipped |
| 9 | 评价 | `from` 或 `to` 当前用户 | `commission_id+from_user` | 分数与信用调整不重复执行 |
| 10 | 通知 | `userId=当前用户` | `legacy_id` 或 `dedupe_key` | 已读状态保留 |
| 11 | 钱包 | 当前用户 | 一人一钱包 | **余额不直接信任**，见 2.6.4 |

### 2.6.4 钱包、图片与种子数据

1. **钱包余额**：旧库余额是前端演示值，可能被篡改。默认不导入余额，统一按环境配置给新用户演示余额；若产品要求保留，需管理员开关且单账号上限（如 ≤500），并写 `audit_logs` 标注「迁移导入演示余额」。
2. **图片**：旧库 `images` 为 Base64；迁移时逐张上传 `campus-media`，成功替换 URL，失败保留原值并列入 `failed`；不因图片失败阻断文本导入。
3. **种子数据**：旧库中的 8 个演示用户、15 帖、12 委托、12 闲置属于种子，不迁移到真实账号；演示环境由管理员执行 `seed` 接口单独初始化（D-11）。
4. **订单号**：旧 `orderNo` 保留；若与新生成规则冲突，按 `legacy_order_no` 保存，业务主键使用新 `orderNo`。
5. **时间**：毫秒数转 `timestamptz`；缺失时间用导入时间并标记 `legacy_time_missing`。

### 2.6.5 失败处理与重试

- **逐类分批**：每类最多 200 条一批；单条失败不阻断同批其他条；返回 `failed:[{entity,legacyId,reason}]`。
- **事务边界**：每批一个事务；批次失败整体回滚该批，已成功批次保留；`migration_runs.result` 记录进度。
- **重试**：前端展示失败清单，可「重试失败项」；同一 `migrateId` 重试时服务端跳过已成功项。
- **中断恢复**：网络断开时前端保留快照与进度；下次进入迁移向导可继续。
- **完成标记**：全部成功或用户选择跳过后写 `campushub_migrated_v2:<uid>`；之后不再自动提示，可在「我的-关于」手动重新导入。

### 2.6.6 迁移验收

| 场景 | 预期 |
|---|---|
| 连续导入两次 | 数据条数不变，第二次返回 `skipped` |
| 模拟网络中断 | 本地 `campushub_db_v1` 仍存在；已成功批次可查 |
| 部分字段非法 | 其他条目成功；失败清单含原因 |
| 迁移后刷新 | 不再提示；「我的帖子/委托/闲置」出现旧数据 |
| 跳过迁移 | 云端为空；不再提示；可手动重新导入 |
## 2.7 部署与配置

### 2.7.1 环境划分

| 环境 | 前端 | 后端/数据库 | 用途 | 数据隔离 |
|---|---|---|---|---|
| local | `file://` 或 `localhost` 静态服务 | dev Supabase 项目 | 开发调试、迁移脚本试跑 | 独立项目 |
| dev | GitHub Pages 预览分支或本地 | dev Supabase | 联调、演示验收 | 独立项目 |
| prod | GitHub Pages `main` | prod Supabase | 公网演示/试运行 | 独立项目 |

`config.js` 根据 `location.hostname` 选择环境；两个 Supabase 项目互不共享数据（REQ-DEP-05）。禁止用同一项目通过 `env` 字段混跑开发与生产数据。

### 2.7.2 Supabase 初始化步骤

1. **创建项目**：dev/prod 各一个，选择离目标用户较近的区域；记录项目 URL、anon key、service_role key（后者只进密钥管理）。
2. **执行数据库迁移**：按顺序执行 `supabase/migrations/`：扩展与枚举 → 表 → 约束/索引 → RLS → 视图 → 触发器 → 事务函数 → 定时任务 → 审计函数。脚本必须可重复执行（`if not exists`/幂等）。
3. **配置 Auth**：启用 Email/Password；关闭公开自助注册（注册统一走 Edge Function 的 service_role 创建，防止绕过学号/手机号校验）；access token 1 小时、refresh token 30 天；关闭匿名登录。
4. **部署 Edge Functions**：`auth-register`、`auth-login`、`commissions-accept`、`commissions-status`、`goods-pay`、`wants-accept`、`admin-*`、`migrations-local`、`ai-chat`、`uploads`、`health`。环境变量：`SERVICE_ROLE_KEY`、`ALLOWED_ORIGINS`、`CAMPUS_EMAIL_DOMAIN`、`AI_API_KEY`（可选）。
5. **创建 Storage 桶**：`campus-media`，公开读；写策略仅本人路径；限制 5MB 与 MIME 白名单；配置 CDN 缓存。
6. **配置定时任务**：每分钟 `expire_commissions()`；每日 `cleanup_notifications()`、`cleanup_audit_logs()`、`reconcile_wallets()`；每周备份检查。
7. **创建管理员**：见 2.7.6；完成后立即验证登录与 `/api/admin/stats`。
8. **可选种子**：演示环境执行 `seed_demo()`；生产保持关闭（D-11）。
9. **健康检查**：`GET /api/health` 返回 `{status:'ok',db:'ok',version}`；配置外部监控每 5 分钟探测。

### 2.7.3 GitHub Pages 配置

1. 仓库设为 Public（免费账号私有仓库无法使用 Pages）；`Settings → Pages → Source: Deploy from a branch → main / (root)`。
2. 前端全部使用相对路径：`css/style.css`、`js/app.js`、`index.html`、`admin.html`；不使用以 `/` 开头的资源路径（REQ-DEP-10）。
3. hash 路由天然支持刷新与直达：`https://<user>.github.io/<repo>/#/forum/p1` 不会 404（REQ-NFR-22）。
4. 发布后在 `config.js` 写入生产 API 基址与 anon key；提交后 Pages 自动构建，5 分钟内生效（REQ-DEP-01）。
5. 静态资源加版本查询串（如 `js/api.js?v=20261127`）避免浏览器强缓存旧代码；每次发布更新版本号。
6. `admin.html` 与 `index.html` 同站点；后台入口不隐藏，但服务端角色校验保证安全（D-13）。
7. 自定义 404 不需要；若未来改用 History 路由，需 `404.html` 回退，当前不引入。

### 2.7.4 配置注入与密钥安全

**纯静态无法藏密钥**，因此采用「公开配置 + 服务端密钥」分层：

| 配置 | 存放位置 | 可见性 | 说明 |
|---|---|---|---|
| `apiBase/supabaseUrl` | `config.js` | 公开 | 项目地址不是秘密 |
| `supabaseAnonKey` | `config.js` | 公开 | Supabase 设计为公开 key；权限由 RLS 决定；只能执行允许的匿名操作 |
| `service_role` | Supabase/CI 环境变量 | **绝密** | 绕过 RLS；仅 Edge Function/初始化脚本使用 |
| `AI_API_KEY` | Edge Function secret | **绝密** | 前端只调 `/api/ai/chat` |
| 管理员初始密码 | 一次性控制台/脚本输出 | **绝密** | 不写入仓库、不写入前端；首次登录强制修改 |
| `ALLOWED_ORIGINS` | Edge Function 环境变量 | 内部 | CORS 白名单 |

**anon key 的安全边界**：anon key 公开是正常设计，它只代表「匿名角色」。真正的安全来自 RLS、表级授权、RPC 校验。必须确保：

1. 所有表启用 RLS，未显式策略默认拒绝。
2. 业务写不直接开放表权限，只经 Edge/RPC。
3. 不在前端使用 `service_role`；扫描 `js/`、`config.js` 不得出现该字符串（REQ-NFR-16）。
4. 定期轮换 service_role 与 AI key；轮换后只更新服务端环境变量。
5. 若安全评审要求「连 anon key 也不暴露」，则改为 Worker 网关持有 Supabase 凭据，前端只调 Worker；代价是网关成为单点，当前不作为默认方案。

### 2.7.5 CORS 与网关

**Edge Functions 白名单**：函数读取 `ALLOWED_ORIGINS`（逗号分隔），对 `Origin` 做精确匹配；不在白名单返回 403，预检不返回 `Access-Control-Allow-Origin`（REQ-DEP-04、REQ-NFR-13）。允许项：

- `https://<user>.github.io`
- 自定义域名（如 `https://campushub.example.com`）
- `http://localhost:<port>`、`http://127.0.0.1:<port>`（仅 dev）

**PostgREST 的限制**：Supabase 直连 REST/Auth 默认对跨域较宽松，无法按 Origin 精确白名单。设计上：

1. **写操作全部走 Edge Functions**，由函数执行 Origin 校验。
2. **读操作走 PostgREST**，依靠 RLS + anon key 保护；CORS 不作为读接口的安全边界。
3. 若验收要求「所有接口都拒绝非白名单 Origin」，在前端与 Supabase 之间加 **Cloudflare Worker**：校验 Origin、限流、转发到 Supabase；`apiBase` 指向 Worker。Worker 只做网关，不承载业务状态。

**推荐拓扑**：演示期 `apiBase = Supabase Functions URL`；正式期 `apiBase = https://api.<domain>`（Worker），前端零改动。

### 2.7.6 管理员账号初始化

1. 使用 Supabase Dashboard 或本地脚本（service_role 从环境变量读取）创建 Auth 用户：合成邮箱 `<adminSid>@campus.local`，随机强密码，`email_confirm=true`。
2. 写入 `app_metadata.role='admin'`；插入 `profiles`（`role='admin', verified=true, credit=100`）与 `wallets`（余额按配置，演示为 0 或 200）。
3. 脚本只在本地/CI 运行，输出一次性初始密码；不把密码写入仓库、`admin.js` 或 `seed.sql`。
4. 首次登录后台强制修改密码（可选但推荐）；修改后吊销旧 refresh token。
5. 验证：普通用户调用 `/api/admin/stats` 必须 403；管理员调用返回 200；审计日志出现管理员登录记录。

### 2.7.7 上线验收步骤

| 步骤 | 操作 | 预期 | 对应需求 |
|---|---|---|---|
| 1 | 打开 `https://<user>.github.io/<repo>/` | 首屏可交互 ≤2.5s；无横向滚动 | REQ-NFR-04/21 |
| 2 | `GET /api/health` | 200，`db:ok` | REQ-NFR-18 |
| 3 | 注册新用户 → 登录 → 刷新页面 | 会话保持；刷新令牌生效 | REQ-AUTH-05/09 |
| 4 | 游客浏览论坛/委托/闲置/搜索 | 正常返回；写操作 401 | REQ-AUTH-10/11 |
| 5 | 未实名发帖 | 403「请先完成实名认证」 | REQ-AUTH-12 |
| 6 | 实名后发帖 → 点赞 → 评论 → 收藏 | 计数一致；通知生成 | REQ-POST-01~13 |
| 7 | 发布委托 → 他人申请 → 选定 → 进行中 → 待验收 → 完成 | 冻结、结算、流水正确；重复完成不重复打款 | REQ-COMM-01~10 |
| 8 | 发布闲置 → 想要 → 接受 → 支付 | 仅一笔成功；余额与流水一致 | REQ-GOODS-01~13 |
| 9 | 通知未读数 | 30s 内更新；点击已读并跳转 | REQ-NOTI-03/08 |
| 10 | 管理员看板/内容审计/用户/订单/举报/日志 | 数值与库一致；匿名追溯写审计 | REQ-ADMIN-01~12 |
| 11 | 用户 A 删除用户 B 的帖子 | 403 | REQ-AUTH-13 |
| 12 | 非白名单 Origin 预检 | 失败/403 | REQ-DEP-04 |
| 13 | 导入旧数据两次 | 第二次幂等，条数不变 | REQ-MIG-03 |
| 14 | 断网后打开页面 | 只读缓存 + 横幅；写按钮禁用 | REQ-MIG-07 |
| 15 | 375×667 检查四页 | 胶囊标签、白卡、主色一致 | REQ-NFR-24 |

### 2.7.8 版本与发布策略

- **前端**：`main` 分支发布；每次发布更新 `config.js` 的资源版本号；回滚用 `git revert` 后重新发布，或切换 Pages 到上一提交。
- **后端**：数据库迁移只做加法（新增列/表/函数），破坏性变更先双写/兼容读，再切默认；Edge Functions 支持版本别名，保留上一版本 24 小时。
- **API 版本**：`/api/v1` 稳定；新增字段不破坏旧前端；删除字段必须走 `/api/v2`（REQ-NFR-23）。
- **功能开关**：`features.write`、`features.ai`、`features.upload`、`features.invite` 由 `config.js` 读取；紧急情况下关闭写操作，前端进入只读，避免错误扩散。

## 2.8 安全与合规、性能、可靠性

### 2.8.1 安全与合规

| 风险 | 控制措施 | 验证 |
|---|---|---|
| 越权读写 | RLS + Edge/RPC 双重校验；资源归属显式判断 | 用户 A 操作 B 的资源 → 403 |
| 匿名泄露 | `post_feed` 视图裁剪；搜索/通知/他人主页统一过滤；管理员追溯写审计 | 遍历公开接口无真实作者 |
| 密码泄露 | Supabase Auth 哈希；日志脱敏；响应不含 password | 扫描接口响应/日志 |
| 令牌泄露 | 短 TTL、刷新轮换、登出吊销、禁止 URL 令牌、CSP、输出转义 | `?token=` → 401 |
| SQL 注入 | 参数化查询/RPC；禁止拼接 SQL | 安全扫描 |
| XSS | `U.esc` 全覆盖；禁止 `innerHTML` 插入未转义用户内容；CSP 限制脚本源 | 发帖含 `<script>` → 原样文本 |
| CSRF | Bearer 头而非 Cookie；CORS 白名单 | 跨站表单无法带令牌 |
| 暴力登录 | 5 次失败锁定 15 分钟；登录限流；审计 | 第 5 次失败 → 429 |
| 刷接口 | 用户/IP 限流；写接口幂等；验证码可选 | 压测触发 429 |
| 文件滥用 | 5MB、MIME 白名单、路径归属、图片压缩 | 上传 exe → 415 |
| 审计篡改 | 只追加；撤销 UPDATE/DELETE；触发器阻止 | 普通用户无接口；管理员也只读 |
| 密钥泄露 | anon key 公开但 RLS 保护；service_role/AI key 仅服务端；仓库扫描 | `js/`、`config.js` 无 secret |
| 依赖风险 | 前端零第三方运行时；若引入 CDN 固定版本 + SRI | 依赖清单评审 |

**合规要点**：

1. 学号、手机号属于个人信息，公开接口必须脱敏；完整值仅本人与管理员可见（REQ-NFR-14）。
2. 迁移与种子数据不把他人隐私带入当前账号；只导入本人数据。
3. 交易为平台内模拟记账，界面明确「演示」，不涉及真实资金（D-06）。
4. 提供隐私说明与数据删除入口；账号删除时匿名化内容、保留必要的交易与审计记录。
5. 数据保留：通知 90 天、审计 180 天、交易长期；到期任务自动清理并记录。
6. 国内正式运营前评估数据出境、备案与等保要求；演示期使用 GitHub Pages + Supabase 需在隐私说明中告知。

### 2.8.2 性能设计

| 目标 | 策略 | 验证 |
|---|---|---|
| 列表 P95 ≤800ms | 覆盖索引；`pageSize≤50`；只 SELECT 必要列；计数冗余；避免 N+1 | 200 并发、20 条/页压测 |
| 详情 P95 ≤500ms | 主键查询；作者/学院摘要随详情返回；缓存 120s | 单条详情压测 |
| 写 P95 ≤1000ms | 事务函数短小；行锁顺序固定；通知异步 outbox；图片不入库 | 发帖/点赞/支付压测 |
| 首屏 ≤2.5s | 静态资源 CDN；CSS/JS 体积控制；首屏只请求必要列表；图片懒加载 | Chrome 4G 模拟 |
| 搜索可用 | `ILIKE` + `pg_trgm` 可选索引；四类分别分页；关键词长度限制 | 1 万帖搜索 |
| 通知轮询低开销 | 只查 `unread-count`；页面隐藏暂停；ETag/缓存 | 30s 轮询压测 |

补充：

1. 列表接口默认返回 `id/title/摘要/计数/作者摘要/时间`，不返回全文与全部图片；详情再取全文。
2. 帖子标签使用 GIN 索引；`created_at desc` 覆盖最新排序；热门排序使用 `like_count+comment_count` 冗余列或物化视图（后续）。
3. Edge Functions 与数据库同区域部署，减少跨区 RTT；启用连接池。
4. 图片上传前压缩；列表使用缩略图 URL；Storage CDN 缓存。
5. 管理端统计使用单次聚合 SQL，避免前端全量遍历；重统计可加 60s 缓存。

### 2.8.3 可靠性设计

| 风险 | 设计 | 验收 |
|---|---|---|
| 数据库故障 | 每日自动备份 + PITR（如套餐支持）；RPO≤24h、RTO≤4h | 恢复演练 |
| 写一半 | 钱包/订单全部在事务函数内；失败整体回滚 | 注入超时 → 状态不变 |
| 重复提交 | `Idempotency-Key` + `order_no+type` 唯一 | 重复支付只记一次 |
| 通知失败 | outbox 重试；主事务不回滚 | 注入通知异常 → 主操作成功 |
| 网络抖动 | 重试 2 次指数退避；401 刷新重放；5xx 退避 | 模拟超时 → 3 次后提示 |
| 依赖故障 | 健康检查 + 熔断 + 只读降级 | 关闭 DB → 前端只读横幅 |
| 定时任务漏跑 | 过期读取时惰性修正；任务幂等可重跑 | 手动停 cron → 详情仍显示已过期 |
| 数据不一致 | 每日对账：钱包余额 vs 流水汇总；差异告警 | 对账报告 |
| 版本回滚 | 前端 git revert；后端加法迁移 + 函数版本别名 | 5 分钟内恢复上一版 |

可用性目标 99.5%：健康检查 5 分钟一次；连续 3 次失败告警；Edge Function 错误率 >1% 告警；数据库连接数/慢查询监控。

### 2.8.4 可观测性

- 每个请求生成 `requestId`，响应头 `X-Request-Id` 返回；日志包含时间、requestId、userId、接口、耗时、结果码（REQ-NFR-17）。
- Edge Function 输出结构化 JSON 日志；敏感字段（密码、token、完整手机号/学号）脱敏。
- 指标：请求量、P50/P95、错误率、401/403/409/429 比例、DB 连接数、慢查询、Storage 流量、通知积压。
- 告警：健康检查失败、错误率、支付失败率、对账差异、备份失败、磁盘/配额。
- 审计日志与运行日志分离；审计只读、保留 180 天。

### 2.8.5 成本控制

1. 免费额度优先：静态 Pages 免费；Supabase 免费层限制数据库/存储/带宽/函数调用，需在演示期监控。
2. 图片压缩与缩略图降低 Storage 与出口流量；列表不返回原图。
3. 通知轮询只查计数；页面隐藏暂停；避免全量拉取。
4. 定时任务合并；清理通知/日志控制表体积。
5. 设置预算告警；超出阈值时自动关闭 AI/上传等可选能力（`features` 开关）。
## 2.9 分阶段实施路径

### 2.9.1 关键链路优先级

先打通五条主链路，其余能力围绕主链路补齐：

1. **认证链路**：注册 → 登录 → 刷新 → 登出 → 会话恢复 → 健康检查。没有这条链路，任何写操作都无法安全落地。
2. **论坛读写链路**：列表/详情（游客）→ 发帖（实名）→ 点赞/收藏/评论/举报 → 通知生成。它是内容型功能的最小闭环，也是页面改造的样板。
3. **委托资金链路**：发布 → 申请 → 选定（冻结）→ 状态推进 → 结算/退款 → 评价。它验证数据库事务、行锁、幂等与钱包一致性。
4. **闲置交易链路**：发布 → 想要 → 接受预订 → 模拟支付 → 上下架/编辑。它复用资金链路的事务模式，验证双流水与并发支付。
5. **后台审计链路**：管理员登录 → 看板 → 内容审计（匿名追溯）→ 用户禁言/信用 → 举报处理 → 审计日志。它验证角色与不可篡改审计。

### 2.9.2 阶段拆分

| 阶段 | 范围 | 主要接口 | 完成标准（退出条件） | 依赖 |
|---|---|---|---|---|
| P0 基础设施 | Supabase 项目、schema、RLS、事务函数骨架、`config.js`、`api.js`、`session.js`、`store.js`/`service.js` 骨架、健康检查、登录/注册、路由异步化 | API-01~05、59 | 新用户可注册登录；刷新页面保持会话；`/api/health` 正常；未登录写操作 401；RPL 基础用例通过 | — |
| P1 只读浏览 | 论坛/委托/闲置列表与详情、搜索、缓存与降级、字段适配 | API-11、13、18(GET)、20、22、29、31、44 | 游客可浏览四类内容；分页/筛选/排序正确；断网显示缓存与只读横幅；375px 视觉不变 | P0 |
| P2 论坛写入 | 发帖、评论、楼中楼、点赞、收藏、举报、通知生成、匿名裁剪 | API-12、14~19、38~41 | 实名用户完成发帖→点赞→评论→收藏；匿名帖公开接口无作者；计数一致；通知 30s 内出现 | P1 |
| P3 委托与钱包 | 发布、申请、选定、状态机、冻结/结算/退款、留言、评价、信用分 | API-21、23~28、42、43 | 完成一单全流程；并发选定仅一人成功；余额不足禁止选定；重复完成不重复打款；钱包/流水一致 | P2 |
| P4 闲置与支付 | 发布、编辑、上下架、想要、接受预订、模拟支付、举报 | API-30、32~37 | 完成一单支付；并发支付仅一笔成功；双流水正确；已售出禁止下架/再买；联系方式仅双方可见 | P3 |
| P5 我的与通知 | 我的帖子/委托/闲置/收藏/点赞/讨论/关注/粉丝、钱包、通知页 | API-05、06、07、10、38~43 | 「我的」七个 Tab 数据正确；通知已读/全部已读；未读数轮询 | P2、P3、P4 |
| P6 管理后台 | 看板、内容审计、匿名追溯、用户管理、订单、举报、审计日志 | API-45~56 | 管理员六视图可用；普通用户访问 403；匿名追溯写审计；统计与库一致；日志只读分页 | P3、P4 |
| P7 迁移与降级 | 旧库检测、导入向导、幂等导入、快照、失败重试、只读缓存 | API-58、59 | 连续导入两次条数不变；失败保留本地；跳过后不再提示；断网只读 | P1、P2 |
| P8 AI 与上传 | 本地规则引擎保留、`/api/ai/chat` 代理、图片压缩/直传 | API-57、60 | 未配置模型时本地可用；模型失败回落；图片上传成功且列表用缩略图 | P2、P3 |
| P9 加固与上线 | RLS 渗透测试、CORS、限流、压测、备份恢复演练、监控告警、验收 | 全部 | 2.7.7 验收全通过；P95 达标；CORS 预检失败；恢复演练 RTO≤4h | P0~P8 |

### 2.9.3 每阶段的交付物

| 阶段 | 交付物 |
|---|---|
| P0 | `supabase/migrations` 初版、`config.js`、`api.js`、`session.js`、登录/注册页改造、健康检查 |
| P1 | `service.js` 只读方法、缓存层、列表/详情页异步化、降级横幅 |
| P2 | 论坛写接口与 RPC、通知 outbox、匿名视图、点赞/收藏唯一约束 |
| P3 | 委托事务函数、钱包约束、结算/退款幂等、评价调分 |
| P4 | 闲置事务函数、双流水、预订互斥、图片占位 |
| P5 | me 子资源接口、通知轮询、我的页面数据源切换 |
| P6 | 管理端 Edge/RPC、审计只读、角色校验 |
| P7 | 迁移 Edge、导入向导、快照与幂等表 |
| P8 | AI 代理、Storage 策略、上传前端压缩 |
| P9 | 测试报告、压测报告、备份恢复记录、上线检查表 |

### 2.9.4 里程碑建议

- **M1（P0+P1）**：公网可打开、可注册登录、可浏览，作为第一个可演示版本。
- **M2（P2）**：论坛多用户共享闭环，验证 RLS 与匿名。
- **M3（P3）**：委托资金闭环，验证事务与并发，是技术风险最高的里程碑。
- **M4（P4+P5）**：闲置交易与个人中心闭环。
- **M5（P6）**：后台可运营、可审计。
- **M6（P7~P9）**：迁移、AI/上传、加固上线。

## 2.10 风险清单与回滚方案

### 2.10.1 风险清单

| 编号 | 风险 | 概率/影响 | 触发信号 | 缓解措施 |
|---|---|---|---|---|
| R-01 | RLS 配置错误导致越权/数据泄露 | 中/高 | 渗透用例返回他人数据；审计异常 | 默认拒绝；策略矩阵评审；自动化 RLS 测试；最小权限；上线前红队 |
| R-02 | XSS 窃取 localStorage 令牌 | 中/高 | 出现未转义内容、可疑脚本 | 全量 `U.esc`；CSP；禁止第三方脚本；短 TTL；异常登录告警 |
| R-03 | Supabase 国内访问不稳定 | 高/中 | 首屏超时、健康检查失败 | Worker 网关/CDN；国内云备选；降级只读；监控多地域 |
| R-04 | CORS 限制不彻底（PostgREST 通配） | 中/中 | 非白名单 Origin 仍可读 | 写全走 Edge；读靠 RLS；严格验收时上 Worker |
| R-05 | 同步渲染改异步引入回归 | 高/中 | 页面空白、加载态卡死、未捕获 Promise | 路由统一捕获；逐页灰度；保留旧页面分支开关；回归清单 |
| R-06 | 迁移重复/脏数据 | 中/高 | 条数翻倍、归属错误 | `migrate_id` 唯一；`legacy_map`；只导本人；快照；可跳过；失败清单 |
| R-07 | 并发选定/支付死锁或超卖 | 中/高 | 409 增多、余额不一致 | 固定锁顺序；短事务；唯一约束；压测；对账 |
| R-08 | 管理员账号丢失/锁定 | 低/高 | 无法进入后台 | 初始化脚本可重置；备份管理员；审计告警；不硬编码前端 |
| R-09 | 种子数据污染生产 | 中/中 | 生产出现演示用户/帖子 | 生产默认关闭；管理员专用；清除接口；发布检查 |
| R-10 | 免费额度/成本超限 | 中/中 | 配额告警、函数限流 | 预算告警；图片压缩；轮询降频；关闭 AI/上传 |
| R-11 | 平台绑定（Supabase） | 中/中 | 需要迁国内云 | 接口层保持 REST/RPC 语义；数据用标准 PostgreSQL；迁移脚本可复用 |
| R-12 | 图片上传滥用/恶意文件 | 中/中 | 存储暴涨、异常 MIME | 5MB/MIME 白名单；路径归属；病毒扫描可选；配额 |
| R-13 | 通知风暴 | 中/低 | 通知表暴涨、未读数异常 | 5 分钟合并；outbox；限流；90 天清理 |
| R-14 | 时间/时区/毫秒转换错误 | 中/低 | 截止时间显示错误、过期误判 | 统一 UTC 存储；适配层转毫秒；边界测试 |
| R-15 | 缓存陈旧导致错误展示 | 中/低 | 操作后页面不更新 | 写后失效；版本号；TTL；手动刷新 |
| R-16 | 合规/隐私问题 | 低/高 | 完整手机号/学号泄露；未告知 | 脱敏视图；隐私说明；删除入口；保留期；最小采集 |

### 2.10.2 回滚策略

**总原则**：前端可快速回退，数据库只做向前兼容的加法；不搞云端/本地双写；回滚以「恢复服务 + 保护数据」为第一目标。

| 场景 | 回滚动作 | 目标时间 | 验证 |
|---|---|---|---|
| 前端新版本白屏/交互异常 | `git revert` 目标提交 → Pages 重新发布；必要时把 `config.js` 指向上一版本资源 | ≤5 分钟 | 首屏、登录、列表可用 |
| 某写链路异常（如支付） | 关闭 `features.write` 或对应功能开关 → 前端只读；后端保留读 | ≤2 分钟 | 写按钮禁用、横幅提示 |
| Edge Function 异常 | 切回上一函数版本别名；或临时把 `apiBase` 指向备用网关 | ≤10 分钟 | 健康检查、核心接口 200 |
| 数据库迁移导致错误 | 执行对应的 down 脚本（仅删除新增对象/列，不动旧数据）；从备份恢复 | ≤4 小时 | 数据条数、关键订单、钱包对账 |
| 数据被误删/损坏 | 使用每日备份/PITR 恢复到故障前时点；重放审计定位影响 | RTO≤4h、RPO≤24h | 恢复后对账、抽样 |
| 管理员无法登录 | 用 service_role 脚本重置密码/恢复 `app_metadata.role`；写审计 | ≤30 分钟 | 后台登录、403 校验 |
| 迁移导入错误 | 用 `migration_runs` 定位批次；删除该批次新记录（保留本地）；重置 `campushub_migrated_v2` | ≤1 小时 | 条数恢复、可重试 |
| 严重安全事件 | 全局登出（吊销 refresh token）、轮换 anon/service key、关闭写、修复后重开 | 立即 | 旧令牌 401、越权用例通过 |

**回滚前检查**：

1. 确认备份可用（最近一次成功时间、恢复演练记录）。
2. 确认回滚脚本只影响新增对象，不删除用户数据。
3. 记录当前版本、迁移版本、错误 requestId 与影响范围。
4. 回滚后执行 2.7.7 的核心验收项（登录、列表、发帖、支付、后台）。

**禁止事项**：

- 禁止在故障时直接清库或重置生产数据。
- 禁止把云端数据反向写入本地 localStorage 作为「恢复」。
- 禁止用 `service_role` 在前端排障。
- 禁止无备份执行破坏性迁移。

### 2.10.3 上线 Go/No-Go 清单

| 检查项 | Go 条件 |
|---|---|
| RLS 渗透 | 用户 A 无法读写 B 的私有资源；匿名帖无作者泄露 |
| 认证 | 注册/登录/刷新/登出/锁定/禁言全部通过 |
| 资金 | 并发选定与并发支付仅一笔成功；重复结算不重复打款 |
| 迁移 | 两次导入幂等；失败可重试；本地快照保留 |
| 降级 | 断网/健康检查失败时只读且提示明确 |
| CORS | 非白名单 Origin 预检失败；白名单正常 |
| 性能 | 列表 P95≤800ms、详情≤500ms、写≤1000ms（演示负载） |
| 备份 | 最近 24h 内有成功备份；恢复演练通过 |
| 视觉 | 四页 375px 无横向滚动；白卡/胶囊/主色不变 |
| 文档 | 隐私说明、管理员操作手册、回滚手册就绪 |
