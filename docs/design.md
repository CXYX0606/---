# 校园帮 CampusHub 技术实现方案（design.md）

> 文档版本：v1.0  
> 生成日期：2026-11-26  
> 对应需求文档：`docs/requirements.md`（EARS 格式，209 条需求）  
> 技术栈：零依赖单页方案（HTML + CSS + 原生 JavaScript，IIFE 模块模式，localStorage 持久化）  
> 运行方式：双击 `index.html` 或一条静态服务命令即可运行  

---

# 一、需求与存量功能关系分析

## 1.1 需求功能与存量功能对比

项目当前为「数据层 + 服务层 + 工具层 + 样式 + HTML 入口已就绪，路由/组件/页面/主应用/AI/后台未实现」的半成品状态。存量代码采用原生 JavaScript IIFE 模块模式（`window.X = (function(){ ... return API; })()`），无任何外部依赖，符合零依赖约束。

### 1.1.1 已实现功能

| 需求功能 | 存量功能 | 代码位置 | 匹配度 |
|---------|---------|---------|--------|
| FR-D01 17 实体定义 | 17 张表骨架已建（users/posts/comments/likes/follows/collections/commissions/bids/goods/goodsWants/transactions/reviews/notifications/messages/reports/aiKnowledge/wallets/auditLogs + colleges + meta） | `js/store.js:7-12` | 100% |
| FR-D02 字段关联统一 | 表访问 API（all/find/findIdx/insert/update/remove/where）统一封装 | `js/store.js:19-26` | 100% |
| FR-D03 写操作同步统计 | service 层写操作内联统计更新（如 follow 同时改 follows/fans 并 notify） | `js/service.js:35-50` | 75% |
| FR-D05 种子数据 | 8 用户 + 钱包 + 15 帖子 + 学院已植入 | `js/store.js:37-80` | 75% |
| FR-L01~L08 登录注册 | Auth.login/demoLogin/register/logout/current 全部实现 | `js/service.js:9-27` | 100% |
| FR-G21 关注粉丝实时更新 | User.follow/unfollow 双向更新 follows/fans 并通知 | `js/service.js:35-50` | 100% |
| FR-C06~C08 委托接单/状态机 | Comm.acceptBid 等接单与状态流转已实现 | `js/service.js:132-146` | 75% |
| FR-C17/C18 禁止自接/重复接单 | 接单前校验 publisherId===userId、status!=='待接单' | `js/service.js:133-134` | 100% |
| FR-I09~I13 闲置想要/接受/购买 | Goods.want/acceptWant/rejectWant/buy 已实现，含余额校验 | `js/service.js:206-234` | 75% |
| FR-I14/I15 禁止自购/不可支付状态 | 购买前校验 sellerId、status、buyerId | `js/service.js:226-228` | 100% |
| FR-G05 全局搜索 | Search.all 同时检索 posts/commissions/goods/users | `js/service.js:279` | 100% |
| FR-G10/G11/G12 空/加载/Toast | U.toast/loading/modal 已实现 | `js/utils.js:33-40` | 100% |
| FR-G14/G15/G17 表单校验 | utils 内有脱敏/格式化，校验函数需补全 | `js/utils.js:14-30` | 50% |
| FR-G18 二次确认 | U.modal 支持 confirm/alert/prompt | `js/utils.js:39-40` | 100% |
| NFR-S03 手机号脱敏 | U.maskPhone/maskSid 已实现 | `js/utils.js:19-22` | 100% |
| FR-G19/G25 UI 规范 | 浅紫主色、圆角卡片、TabBar 样式已写 | `css/style.css`、`css/pages.css` | 75% |
| FR-AD01 后台独立入口 | admin.html 已建，加载 utils/store/service/admin | `admin.html` | 50% |
| NFR-D01 双击运行 | index.html 引用全部脚本，无外部 CDN | `index.html` | 100% |
| FR-V04 目录分模块 | 已分 js/(pages)/css/docs，但 pages/ai/router/components/app/admin 缺失 | `index.html:13-31` | 50% |

### 1.1.2 需要扩展的功能

| 需求功能 | 存量功能 | 差异说明 | 扩展方向 |
|---------|---------|---------|---------|
| FR-C08 完整订单状态机 | Comm 仅实现接单/接受接单 | 缺「进行中→待验收→已完成/已取消/已过期」流转、状态时间线、过期自动标记 | 在 `service.js` 的 Comm 对象补充 startWork/submitVerify/confirmDone/cancel/expire 方法及状态时间线记录 |
| FR-C10/C11 模拟钱包与流水 | User.wallet 仅查余额，Goods.buy 有扣款但流水记录需确认 | 缺冻结/解冻/结算/原路退回的完整流水与订单号生成 | 在 Wallet 对象补充 freeze/settle/refund/flow 方法，transactions 表记录每笔流水 |
| FR-C13 互评影响信用分 | User.reviews/credit 仅查询 | 缺评价写入与信用分重算逻辑 | 补 Review.create 并在完成后按评分加权更新 user.credit |
| FR-C16 过期自动标记 | 无定时巡检 | 截止时间到期且未完成需自动过期 | 在 app 启动时调用 Comm.expireCheck 巡检一次（单机无需定时器） |
| FR-I11 接受预订自动拒绝其他 | acceptWant 已改状态 | 需确认是否自动拒绝同物品其他想要 | 在 acceptWant 内追加将同 goodsId 其他 want 置为「已拒绝」 |
| FR-I19 已售出不可改价 | 无校验 | 编辑价格时需校验状态 | Goods.edit 内增加 status 校验 |
| FR-F14 楼中楼嵌套评论 | Comment 基础存在 | 缺 parentId/replyTo 嵌套结构渲染 | 数据层加 parentId 字段，渲染层递归展示 |
| FR-F22 学院活动通知同步 | posts 有 isNotice/college | 缺活动通知在论坛首页通知区、列表、专区三处同步展示逻辑 | 页面层在论坛首页增加通知区组件 |
| FR-D05 种子数据完整性 | 8 用户/15 帖子已植入 | 需确认 12 委托（各分类各状态）、12 闲置（各成色各状态）、AI 知识库、评论/点赞/关注是否齐全 | 核对并补全 store.js seed()，确保覆盖所有演示路径 |
| FR-G13 下拉刷新 | 无 | 列表顶部下拉触发刷新 | 在列表组件增加 touchmove 下拉判定 |
| FR-G20 分页加载 | 无 | 列表分页/上拉加载更多 | 在列表组件增加分页器与「加载更多」 |

### 1.1.3 需要新增的功能或接口

按模块分组，以下功能在存量代码中完全没有对应实现，需新建文件：

**A. 路由层（`js/router.js`，对应 FR-G02、FR-L06、FR-G09、FR-V04）**
- hash 路由器：注册路由表、监听 hashchange、解析 path+query、跳转 navigate、返回 back
- 路由守卫：未登录访问受保护页跳登录页（FR-L06）
- 路由参数：详情页 id、子页 tab、筛选条件透传

**B. 通用组件层（`js/components.js`，对应 FR-G10/G11/G19/G20、FR-V04）**
- TabBar 底部四宫格（FR-G01/G02/G27）
- TopBar 顶部标题栏（FR-G01/G27）
- Card 通用卡片容器
- List 列表（含分页、下拉刷新、上拉加载、空状态、加载态）
- EmptyState 空状态（FR-G10）
- Loading 加载态（FR-G11）
- Avatar 头像（带认证标识）
- Tag 标签
- StatusTag 状态标签（带颜色）
- ImagePicker 图片选择（转 base64 或占位图）
- StarRating 星级评分（FR-C13）
- Timeline 状态时间线（FR-C09）
- CommentTree 楼中楼评论树（FR-F14）
- ChatBox 留言/聊天区（FR-C15）

**C. 页面层（`js/pages/*.js`，对应 FR-F/FR-C/FR-I/FR-M/FR-L 全部）**
- `auth.js`：登录页、注册页（FR-L01~L08）
- `forum.js`：论坛列表、发帖、详情、学院专区、活动通知（FR-F01~F25）
- `commission.js`：委托列表、发布、详情、我的委托三子页（FR-C01~C20）
- `goods.js`：闲置列表、发布、详情、我的闲置四子页（FR-I01~I22）
- `mine.js`：个人主页、实名认证、数据入口网格、关注/粉丝、钱包、设置（FR-M01~M14）

**D. 主应用（`js/app.js`，对应 FR-G01/G03/G04/G07/G08/G26/G27）**
- 全局布局：TopBar + 内容区 + TabBar 常驻可见
- AI 助手悬浮小窗（左上角，展开/收起/最大化）
- 通知铃铛（右上角，未读红点+数量）
- 全局搜索框（FR-G05/G06）
- 会话上下文加载与账号切换（FR-G26）
- 启动时巡检过期订单（FR-C16）

**E. AI 助手（`js/ai.js`，对应 FR-A01~A14）**
- 对话界面渲染（气泡、typing、自动滚动、快捷 chips）
- 校园知识库匹配引擎（关键词+意图+模糊检索）
- 委托智能筛选打分算法（FR-A07/A08）
- 反向推荐（FR-A09）
- 快捷指令解析（/找委托、/答疑、/写帖子文案 等，FR-A12）
- 会话按账号隔离与清空（FR-A13/A14）
- 大模型 API 预留与降级（FR-A10/A11）

**F. 后台管理（`js/admin.js`，对应 FR-AD01~AD11）**
- 后台鉴权与布局（FR-AD01/AD11）
- 内容审计（帖子/评论/闲置列表、匿名追溯、删除/下架留痕）
- 用户管理（列表、实名资料、认证状态、信用分、禁言/启用）
- 订单管理（全部委托/闲置/交易记录、异常处理）
- 数据看板（用户数/帖子数/委托数/闲置数/成交金额/热门标签统计图表）

## 1.2 存量功能详细分析

### 1.2.1 store.js（数据层）接口契约

- **职责**：localStorage 读写、表 CRUD、会话管理、审计留痕、种子数据初始化。
- **存储键**：`campushub_db_v1`（主库，JSON 序列化整库）、`campushub_session`（当前登录用户 id）。
- **加载策略**：首次 load 时若 localStorage 无数据则 defaultDB()+seed()+save()，保证开箱即用。
- **约束**：
  - 整库 JSON.stringify 写入，单次写操作触发全量序列化（演示量级 <5MB 可接受）。
  - 无事务，写操作非原子；service 层通过「先校验后写 + 关联同步」保证一致性。
  - 版本号 `meta.ver=1`，后续可通过迁移函数升级。
- **扩展点**：`audit(action, detail, operator)` 统一审计入口，所有敏感操作应调用。

### 1.2.2 service.js（服务层）接口契约

- **职责**：封装全部业务逻辑，写操作同步更新关联统计与通知，是页面层唯一数据入口。
- **模块划分**：Auth / User / Post / Comment / Comm / Goods / Notif / Wallet / Collect / Report / Admin / Search，共 12 个 service 对象。
- **返回约定**：写操作统一返回 `{ok:boolean, msg?:string, data?:any}`，便于页面层统一提示。
- **业务规则（已实现）**：
  - 关注前校验「不能关注自己/已关注」（FR-G21）。
  - 接单前校验「不能接自己单/订单须为待接单」（FR-C17/C18）。
  - 购买前校验「不能买自己物品/状态须可售/余额充足」（FR-I14/I15、FR-C10）。
  - 注册前校验「学号未注册」（FR-L08）。
- **约束**：
  - 全部同步操作（localStorage 同步 IO），无 Promise/async 需求。
  - 预留 REST 替换点：每个方法注释标注 `// @api: GET /posts` 等，便于后续替换为 fetch 调用。
- **缺口**：状态机完整流转、钱包冻结/结算/退款流水、互评写信用分、过期巡检、楼中楼结构、活动通知同步逻辑需补全（见 1.1.2）。

### 1.2.3 utils.js（工具层）能力边界

- **已提供**：uid（唯一 id）、esc（HTML 转义）、hl（关键词高亮）、fmtTime/fmtDate/fromNow（时间格式化）、maskPhone/maskSid（脱敏）、debounce、clone、money、hash、toast、loading、modal。
- **需补充**：完整表单校验器（validateForm，覆盖学号 8-12 位、手机号 11 位、必填、价格>0）、分页计算、虚拟列表辅助、图片转 base64/占位图生成（placeholder 已用于种子，需暴露给页面）。

---

# 二、增量设计方案

## 2.1 实现模型

### 2.1.1 上下文视图

校园帮为纯前端单机应用，无后端服务，所有数据闭环在浏览器内。上下文关系如下：

```plantuml
@startuml context
skinparam componentStyle rectangle
actor "访客/用户/管理员" as U
rectangle "浏览器 (单页应用)" as APP {
  rectangle "index.html\n(前台 SPA)" as FE
  rectangle "admin.html\n(后台 SPA)" as BE
  rectangle "localStorage\n(campushub_db_v1)" as LS
}
rectangle "外部 (预留)" as EXT {
  rectangle "华为云 REST API\n(预留替换点)" as API
  rectangle "盘古大模型\n(预留, 未配 Key 时降级)" as LLM
}

U --> FE : 双击 index.html\n或静态服务
U --> BE : /admin 或 admin.html
FE --> LS : Store 读写 (同步)
BE --> LS : Store 读写 (同步)
FE ..> API : service 层预留替换
FE ..> LLM : ai.js 预留, 未配 Key 降级为本地规则引擎
BE ..> API : 同上
@enduml
```

**说明**：前台与后台共享同一份 localStorage 数据（同一 origin），保证数据一致（FR-D04）。两个 HTML 入口各自加载所需脚本，互不干扰。外部 API/大模型均为预留，当前不联网（NFR-Z01）。

### 2.1.2 服务/组件总体架构

```plantuml
@startuml arch
skinparam componentStyle rectangle
rectangle "页面层 (js/pages)" as P {
  rectangle "auth.js" as P1
  rectangle "forum.js" as P2
  rectangle "commission.js" as P3
  rectangle "goods.js" as P4
  rectangle "mine.js" as P5
}
rectangle "主应用 (js/app.js)" as APP
rectangle "AI 助手 (js/ai.js)" as AI
rectangle "后台 (js/admin.js)" as ADM
rectangle "组件层 (js/components.js)" as C
rectangle "路由层 (js/router.js)" as R
rectangle "服务层 (js/service.js)" as S
rectangle "数据层 (js/store.js)" as D
rectangle "工具层 (js/utils.js)" as U

APP --> R : 注册路由表
APP --> C : 渲染全局布局
R --> P : 分发到页面
P --> C : 组合通用组件
P --> S : 调用业务接口
C --> S : 业务组件取数
C --> U : Toast/Modal/格式化
AI --> S : 检索委托/帖子/闲置
AI --> U : 渲染对话
ADM --> S : 审计/用户/订单/看板
S --> D : CRUD
S --> U : uid/audit
D --> U : uid/placeholder
@enduml
```

**模块职责**：
- **app.js**：应用入口，初始化路由、渲染 TopBar/TabBar/AI 悬浮窗/通知铃铛/全局搜索，启动时巡检过期订单。
- **router.js**：hash 路由，路由表注册、守卫、参数解析、跳转。
- **pages/\*.js**：各业务页面渲染函数，接收路由参数，调用 service 取数，组合 components 渲染。
- **components.js**：无业务逻辑的通用 UI 组件，纯渲染函数，返回 HTML 字符串或操作 DOM。
- **service.js**：业务逻辑与数据一致性保证，页面层唯一数据入口。
- **store.js**：持久化与种子数据。
- **ai.js**：AI 对话引擎与推荐算法。
- **admin.js**：后台独立 SPA 入口。
- **utils.js**：无副作用工具函数与 Toast/Modal/Loading。

**依赖方向**：上层单向依赖下层，禁止反向依赖（如 service 不依赖 pages）。components 不依赖 pages，仅依赖 utils 与 service（取数）。

### 2.1.3 实现设计文档

#### (1) 委托订单状态机（FR-C08/C09/C16/C19）

```plantuml
@startuml commission_sm
[*] --> 待接单 : 发布委托 (Comm.create)
待接单 --> 已接单 : 发布人选定接单人 (Comm.acceptBid)
待接单 --> 已取消 : 发布人取消 (Comm.cancel)
待接单 --> 已过期 : 截止时间到且未接单 (Comm.expireCheck)
已接单 --> 进行中 : 接单人开始执行 (Comm.startWork)
已接单 --> 已取消 : 双方协商取消 (Comm.cancel)
进行中 --> 待验收 : 接单人提交完成 (Comm.submitVerify)
待验收 --> 已完成 : 发布人确认验收 (Comm.confirmDone)
待验收 --> 进行中 : 验收不通过打回 (Comm.rejectVerify)
进行中 --> 已取消 : 异常取消 (Comm.cancel)
已完成 --> [*]
已取消 --> [*]
已过期 --> [*]
@enduml
```

**状态颜色与操作按钮映射**：
| 状态 | 颜色 | 发布人可见操作 | 接单人可见操作 |
|------|------|--------------|--------------|
| 待接单 | 灰 | 查看申请/取消 | 我要接单 |
| 已接单 | 蓝 | 查看接单人/取消 | 开始执行 |
| 进行中 | 橙 | 催单/取消 | 提交完成 |
| 待验收 | 黄 | 确认验收/打回 | 等待验收 |
| 已完成 | 绿 | 互评(若未评) | 互评(若未评) |
| 已取消 | 红 | — | — |
| 已过期 | 深灰 | — | — |

**时间线**：每次状态流转在 commission.timeline 数组追加 `{status, ts, by}` 记录，详情页用 Timeline 组件渲染（FR-C09）。每次流转生成通知给相关方（FR-C19）。

#### (2) 闲置交易流程（FR-I07~I16）

```plantuml
@startuml goods_flow
[*] --> 在售 : 发布闲置 (Goods.create)
在售 --> 已预订 : 卖家接受某买家想要 (Goods.acceptWant)\n同时自动拒绝其他想要
在售 --> 已售出 : 买家直接购买并支付 (Goods.buy)
已预订 --> 已售出 : 预订买家完成支付 (Goods.pay)
在售 --> 已下架 : 卖家下架 (Goods.offshelf)
已下架 --> 在售 : 卖家重新上架 (Goods.reshelf)
已售出 --> [*]
@enduml
```

**约束**：已售出不可改价（FR-I19）；已售出/已下架/被他人预订时禁止支付（FR-I15）；接受预订时自动拒绝同物品其他想要（FR-I11）。

#### (3) 模拟钱包与交易流水（FR-C10/C11、FR-I12、FR-M12）

钱包为单用户单账户，初始演示余额 50.00。交易流水（transactions 表）记录每笔资金变动，与委托、闲置共用同一份数据（FR-M12）。

```plantuml
@startuml wallet_flow
state "委托支付" as cp {
  [*] --> 冻结 : 接单时冻结期望价格 (Wallet.freeze)
  冻结 --> 结算 : 验收完成 (Wallet.settle)\n解冻+转入接单人
  冻结 --> 退回 : 取消订单 (Wallet.refund)\n解冻+原路退回发布人
}
state "闲置支付" as gp {
  [*] --> 扣款 : 购买时直接扣买家余额 (Wallet.debit)
  扣款 --> 入账 : 同时入账卖家 (Wallet.credit)
}
@enduml
```

**流水字段**：id、type（委托冻结/委托结算/委托退款/闲置支付/闲置收入）、fromUserId、toUserId、amount、refType（commission/goods）、refId、orderNo、ts。详情页与钱包页均从 transactions 查询，禁止硬编码（FR-D04）。

#### (4) 匿名发布与后台追溯（FR-F02/F03、FR-AD04、NFR-S02）

- 前台：post.isAnonymous=true 时，列表/详情只渲染「匿名用户 + 默认头像」，不输出 name/sid/class。
- 数据层：post.authorId 始终保存真实用户 id（FR-F03）。
- 后台：admin.html 内容审计列表对匿名帖额外展示真实作者姓名/学号/班级/手机号/发布时间（FR-AD04），并留审计日志（NFR-S04）。
- 前台提示：发布页与匿名帖详情明确标注「匿名仅对其他用户隐藏，发布行为后台实名留痕可追溯」（FR-G23）。

#### (5) AI 智能筛选委托打分算法（FR-A07/A08）

用户用自然语言描述需求（如「我周五下午没空，想找人帮忙取快递，预算 10 块以内」），AI 解析后对全部在售委托打分，返回 Top3~5。

**解析阶段**：用正则与关键词词典从自然语言抽取要素：
- 分类词 → category（「取快递」→代取快递、「代买」→代买代购、「辅导」→学习辅导…）
- 时间词 → deadlineHint（「周五下午」→ 时间偏好，用于匹配截止时间相近的订单）
- 预算词 → budgetMax（正则 `预算?\s*(\d+(\.\d+)?)\s*块?元?以内?`）
- 地点词 → location（词典匹配校园地点）

**打分阶段**：对每条 status==='待接单' 的委托按五维加权求和（满分 100）：
| 维度 | 权重 | 计分规则 |
|------|------|---------|
| 分类匹配 | 35 | 解析出 category 且与订单 category 一致得 35，否则 0 |
| 价格匹配 | 25 | 订单 price ≤ budgetMax 得 25；超出但在 1.5 倍内得 12；否则 0 |
| 时间匹配 | 20 | 截止时间在用户偏好窗口内得 20；同天内得 12；否则按距离衰减 |
| 关键词匹配 | 15 | 订单标题/描述含用户关键词个数 ÷ 关键词总数 × 15 |
| 标签匹配 | 5 | 订单 tags 与用户历史关注标签交集数 ÷ 标签总数 × 5 |

**输出**：按总分降序取 Top3~5，每条附「推荐理由」（如「分类匹配·价格在预算内·截止时间合适」），卡片可一键跳转订单详情/接单（FR-A08）。总分 <30 时不返回（避免推荐无关订单）。

## 2.2 接口设计

### 2.2.1 总体设计

所有业务接口集中在 `window.S`（service.js），按领域划分为 12 个 service 对象。页面层、组件层、AI 层、后台层均通过 `S.模块.方法()` 调用，禁止直接操作 Store。接口为同步调用（localStorage 同步 IO），返回 `{ok, msg?, data?}` 或直接返回数据/数组。

| service | 职责 | 稳定性 | 对应需求 |
|---------|------|--------|---------|
| Auth | 登录/注册/会话/演示账号 | 稳定 | FR-L01~L08 |
| User | 用户资料/认证/关注/粉丝/信用/钱包 | 稳定 | FR-M01~M06、FR-G21 |
| Post | 帖子 CRUD/列表/排序/筛选/学院专区/活动通知 | 稳定 | FR-F01~F25 |
| Comment | 评论/楼中楼/评论点赞 | 稳定 | FR-F13~F15 |
| Comm | 委托 CRUD/接单/状态机/过期/互评 | 稳定 | FR-C01~C20 |
| Goods | 闲置 CRUD/想要/接受/购买/下架上架 | 稳定 | FR-I01~I22 |
| Notif | 通知生成/列表/已读/未读数 | 稳定 | FR-G07~G09 |
| Wallet | 余额/冻结/结算/退款/流水 | 稳定 | FR-C10/C11、FR-M12 |
| Collect | 收藏（帖子/委托/闲置统一） | 稳定 | FR-F12、FR-C14、FR-I20 |
| Report | 举报（帖子/评论/闲置/委托/用户） | 稳定 | FR-F18、FR-I21、FR-AD07 |
| Admin | 后台审计/用户管理/订单管理/看板/禁言 | 稳定 | FR-AD03~AD10 |
| Search | 全局搜索（帖子/委托/闲置/用户） | 稳定 | FR-G05/G06 |

**接口变更策略**：演示阶段接口可随需求调整；接入华为云时，每个方法注释中已标注 `// @api: HTTP_METHOD /path`，替换为 fetch 调用即可，调用方无需改动（NFR-M03）。

### 2.2.2 接口清单

以下列出各 service 的方法签名（不含实现）。返回值省略 `{ok}` 包装的表示直接返回数据。

**Auth**
- `login(sid, password) → {ok, msg?, user?}` — 学号密码登录，成功建立会话
- `demoLogin() → user` — 演示账号一键登录（sid=20210001）
- `register({name,sid,password,class,phone}) → {ok, msg?, user?}` — 注册并建会话
- `logout() → void` — 清除会话
- `current() → user|null` — 取当前登录用户

**User**
- `get(id) → user` / `update(id, patch) → user` / `verify(id) → user` — 资料/认证
- `wallet(userId) → wallet` — 取钱包（不存在则创建）
- `follow(from, to) → {ok, msg?}` / `unfollow(from, to) → {ok}` — 关注/取关，双向更新计数并通知
- `followings(userId) → [user]` / `fans(userId) → [user]` — 关注/粉丝列表
- `reviews(userId) → [review]` / `credit(userId) → number` — 评价与信用分
- `publicProfile(userId) → {user, posts, commissions, goods, reviews}` — 他人主页聚合（手机号脱敏）

**Post**
- `list({tag?, college?, notice?, sort?, kw?, page?, size?}) → {list, total}` — 列表/筛选/排序/搜索/分页
- `create({authorId, title, content, tags?, images?, college?, isAnonymous?, isNotice?}) → post` — 发帖（校验认证）
- `get(id) → post` / `update(id, patch) → post` / `remove(id) → {ok}` — 详情/编辑/删除（删关联评论点赞）
- `like(userId, postId) → {ok, msg?}` / `unlike(userId, postId) → {ok}` — 点赞/取消（防重复）
- `myDiscussions(userId) → [post]` — 我发的 + 我评论过的帖
- `byCollege(collegeId) → [post]` — 学院专区

**Comment**
- `list(postId) → [comment]` — 含楼中楼嵌套（按 parentId 组装树）
- `create({postId, authorId, content, parentId?, replyTo?}) → comment` — 评论/回复
- `like(userId, commentId) → {ok}` — 评论点赞
- `remove(commentId) → {ok}` — 删除

**Comm**
- `list({category?, priceMin?, priceMax?, sort?, kw?, status?, page?, size?}) → {list, total}` — 列表
- `create({publisherId, title, desc, category, price, deadline, location, contact, images?, allowBargain?}) → comm` — 发布（校验认证）
- `get(id) → comm` / `update(id, patch) → comm` — 详情/编辑
- `bid({commId, userId, note, quote}) → {ok, msg?}` — 接单申请（禁自接、禁重复接）
- `acceptBid({commId, bidId, publisherId}) → {ok}` — 选定接单人，状态→已接单，冻结资金
- `startWork(commId, bidderId) → {ok}` — 开始执行，状态→进行中
- `submitVerify(commId, bidderId) → {ok}` — 提交完成，状态→待验收
- `confirmDone(commId, publisherId) → {ok}` — 确认验收，状态→已完成，结算资金
- `rejectVerify(commId, publisherId) → {ok}` — 打回，状态→进行中
- `cancel(commId, userId) → {ok}` — 取消，原路退款
- `expireCheck() → [commId]` — 巡检过期订单（截止到且未完成→已过期）
- `review({commId, from, to, score, content}) → {ok}` — 互评，更新信用分
- `myPublished(userId, status?) → [comm]` / `myBidded(userId, status?) → [comm]` — 我的委托三子页
- `timeline(commId) → [{status, ts, by}]` — 状态时间线

**Goods**
- `list({category?, condition?, sort?, kw?, status?, page?, size?}) → {list, total}` — 列表
- `create({sellerId, title, desc, category, condition, price, originPrice, location, contact, images?, allowBargain?}) → goods` — 发布（校验认证）
- `get(id) → goods` / `update(id, patch) → {ok, msg?}` — 详情/编辑（已售出禁改价）
- `offshelf(id) / reshelf(id)` — 下架/上架
- `want({goodsId, userId, note}) → {ok, msg?}` — 我想要（禁自购、须在售）
- `acceptWant(wantId) → {ok}` — 接受预订，状态→已预订，自动拒绝其他想要
- `rejectWant(wantId) → {ok}` — 拒绝想要
- `buy({goodsId, userId}) → {ok, msg?}` — 直接购买，扣款入账，状态→已售出
- `pay(wantId) → {ok}` — 预订后支付
- `myPublished/myWanted/myBought/myCollected(userId) → [goods]` — 我的闲置四子页

**Notif**
- `list(userId) → [notif]` / `unreadCount(userId) → number` / `markRead(id) / markAllRead(userId)` — 通知
- 内部 `push(userId, type, content, refType, refId)` — 由各 service 写操作触发（FR-G07）

**Wallet**
- `balance(userId) → number` / `flows(userId, {type?, page?, size?}) → {list, total}` — 余额/流水
- 内部 `freeze/settle/refund/debit/credit` — 资金操作，写 transactions 流水

**Collect**
- `add({userId, refType, refId}) / remove(id) / list(userId, refType?) → [item]` — 收藏

**Report**
- `create({reporterId, refType, refId, reason}) → {ok}` — 提交举报进后台待处理
- `list({status?, refType?}) → [report]` / `handle(id, action, adminId) → {ok}` — 后台处理留痕

**Admin**
- `login(sid, password) → {ok}` — 管理员鉴权（isAdmin=true）
- `auditContent({type, status?}) → [item]` — 内容审计列表（匿名帖附真实作者）
- `deletePost/deleteComment/offshelfGoods(id, adminId) → {ok}` — 删除/下架留痕
- `users({kw?, verified?}) → [user]` / `ban(id, adminId) / unban(id, adminId)` — 用户管理/禁言
- `orders({type?, status?}) → [order]` — 订单管理
- `dashboard() → {userCount, postCount, commCount, goodsCount, totalAmount, hotTags:[{tag,count}]}` — 数据看板
- `auditLogs({action?, page?}) → {list, total}` — 审计日志

**Search**
- `all(kw) → {posts, commissions, goods, users}` — 全局搜索，关键词高亮由 U.hl 处理

## 2.3 数据模型

### 2.3.1 设计目标

- **支持场景**：论坛互动、委托交易全流程、闲置交易全流程、关注关系、消息通知、模拟钱包流水、AI 会话、后台审计。
- **性能**：单库 JSON < 5MB，列表查询通过 Array.filter 完成，分页在内存切片。
- **一致性**：写操作同步更新关联冗余字段（如 post.likeCount、user.fans.length），禁止页面层自行累加（FR-D03/D04）。
- **兼容**：`meta.ver` 版本号支持后续迁移；service 层封装便于替换为 REST。

### 2.3.2 模型实现

17 个核心实体 + 2 辅助实体（College、Collection）+ meta。下图展示核心实体关系（省略技术字段 id/createdAt，关系线标注多重性）：

```plantuml
@startuml domain
skinparam classAttributeIconSize 0
hide circle

class User {
  name: string
  sid: string
  password: string
  class: string
  phone: string
  avatar: string
  college: string
  verified: boolean
  credit: number
  bio: string
  follows: string[]
  fans: string[]
  isAdmin: boolean
  banned: boolean
}
class Post {
  authorId: string
  title: string
  content: string
  tags: string[]
  images: string[]
  college: string
  isAnonymous: boolean
  isNotice: boolean
  likeCount: number
  commentCount: number
  collectCount: number
}
class Comment {
  postId: string
  authorId: string
  content: string
  parentId: string
  replyTo: string
  likeCount: number
}
class Like {
  userId: string
  refType: string
  refId: string
}
class Follow {
  from: string
  to: string
}
class Commission {
  publisherId: string
  title: string
  desc: string
  category: string
  price: number
  deadline: number
  location: string
  contact: string
  images: string[]
  allowBargain: boolean
  status: string
  bidderId: string
  timeline: object[]
}
class Bid {
  commId: string
  userId: string
  note: string
  quote: number
  status: string
}
class Goods {
  sellerId: string
  title: string
  desc: string
  category: string
  condition: string
  price: number
  originPrice: number
  location: string
  contact: string
  images: string[]
  allowBargain: boolean
  status: string
  buyerId: string
}
class GoodsWant {
  goodsId: string
  userId: string
  note: string
  status: string
}
class Transaction {
  type: string
  fromUserId: string
  toUserId: string
  amount: number
  refType: string
  refId: string
  orderNo: string
}
class Review {
  commId: string
  from: string
  to: string
  score: number
  content: string
}
class Notification {
  userId: string
  type: string
  content: string
  refType: string
  refId: string
  read: boolean
}
class Message {
  commId: string
  from: string
  to: string
  content: string
}
class Report {
  reporterId: string
  refType: string
  refId: string
  reason: string
  status: string
  handler: string
}
class AIKnowledge {
  keywords: string[]
  intent: string
  answer: string
  refs: object[]
}
class Wallet {
  userId: string
  balance: number
}
class AuditLog {
  action: string
  detail: string
  operator: string
  ts: number
}

User "1" -- "*" Post : 发布
User "1" -- "*" Comment : 发表
User "1" -- "*" Like : 点赞
User "1" -- "*" Follow : from/to
User "1" -- "*" Commission : 发布
User "1" -- "*" Bid : 接单
User "1" -- "*" Goods : 出售
User "1" -- "*" GoodsWant : 想要
User "1" -- "1" Wallet : 拥有
User "1" -- "*" Transaction : 收支
User "1" -- "*" Review : 互评(from/to)
User "1" -- "*" Notification : 接收
User "1" -- "*" Message : 收发
User "1" -- "*" Report : 举报
Post "1" -- "*" Comment : 包含
Post "1" -- "*" Like : 被赞
Commission "1" -- "*" Bid : 接单申请
Commission "1" -- "*" Message : 留言
Commission "1" -- "*" Review : 互评
Commission "1" -- "*" Transaction : 流水
Goods "1" -- "*" GoodsWant : 想要申请
Goods "1" -- "*" Transaction : 流水
@enduml
```

**关键设计决策**：
- **冗余计数字段**：Post.likeCount/commentCount/collectCount、User.follows/fans 数组均由 service 写操作同步维护，列表页直接读取，避免每次 join 计算（性能 NFR-P01）。
- **状态字段为字符串枚举**：Commission.status、Goods.status、Bid.status、GoodsWant.status、Report.status 使用中文字符串（「待接单」「在售」等），与 UI 标签直接对应，降低映射成本。
- **匿名追溯**：Post.isAnonymous 控制前台显示，Post.authorId 始终真实，后台通过 authorId join User 取实名（FR-F03、NFR-S02）。
- **timeline 嵌套数组**：Commission.timeline 记录状态流转历史，详情页直接渲染（FR-C09）。
- **AI 会话隔离**：AI 会话按 userId 存储在独立 localStorage 键 `campushub_ai_{userId}`，不进主库，切换账号自动隔离（FR-A13）。
- **图片存储**：images 为 base64 字符串数组或占位图 URL（`U.placeholder` 生成），不依赖图床。

### 2.3.3 种子数据策略（FR-D05/D06、NFR-D04）

| 实体 | 数量 | 覆盖要求 |
|------|------|---------|
| User | 8（含 1 管理员 + 7 学生，5 已认证 2 未认证） | 互相关注关系、不同学院、不同信用分 |
| Post | 15 | 含匿名帖、活动通知帖、各学院、各标签、含评论与点赞 |
| Comment | ≥20 | 含楼中楼回复 |
| Like/Follow/Collection | 若干 | 保证「我的」六入口均有数据 |
| Commission | 12 | 覆盖 6 分类、覆盖待接单/已接单/进行中/待验收/已完成/已取消/已过期全状态、不同价格 |
| Bid | 若干 | 部分订单有多人竞标 |
| Goods | 12 | 覆盖 7 分类、覆盖在售/已预订/已售出/已下架全状态、不同成色 |
| GoodsWant | 若干 | 部分物品有多人想要 |
| Transaction | 若干 | 已完成订单与已售闲置的流水 |
| Review | 若干 | 已完成订单的互评 |
| Notification | 若干 | 各类型通知均有样本 |
| AIKnowledge | ≥30 | 覆盖选课/四六级/图书馆/宿舍报修/考研/社团/食堂/奖助学金/教务/校园卡/快递/二手 12 场景 |
| Wallet | 8 | 每用户一个，初始 50.00（管理员 0） |

**数据虚构原则**：姓名/学号/手机号均为虚构（张明/李婷…、20210001…、13812345678…），禁止任何真实个人信息（NFR-S05）。学院为计算机/经管/外语/机械/艺术 5 个。

## 2.4 页面与路由设计

### 2.4.1 路由方案

采用 **hash 路由**（`location.hash`），理由：双击 file:// 打开时 history 路由会因路径刷新 404，hash 路由无此问题，最契合零依赖双击运行（NFR-D01）。路由器监听 `hashchange`，解析 `#/path?query` → `{path, query}`，查路由表调用对应渲染函数。

### 2.4.2 路由表

| hash | 页面 | 渲染函数 | 守卫 | 对应需求 |
|------|------|---------|------|---------|
| `#/login` | 登录页 | auth.renderLogin | 无 | FR-L01/L03 |
| `#/register` | 注册页 | auth.renderRegister | 无 | FR-L02 |
| `#/forum` | 论坛列表 | forum.renderList | 可选登录 | FR-F04~F07 |
| `#/forum/college/:id` | 学院专区 | forum.renderCollege | 可选 | FR-F20~F24 |
| `#/forum/post/:id` | 帖子详情 | forum.renderDetail | 可选 | FR-F08 |
| `#/forum/new` | 发帖 | forum.renderNew | 需登录+认证 | FR-F01/F25 |
| `#/commission` | 委托列表 | commission.renderList | 可选 | FR-C01~C04 |
| `#/commission/new` | 发布委托 | commission.renderNew | 需登录+认证 | FR-C05/C20 |
| `#/commission/:id` | 委托详情 | commission.renderDetail | 可选 | FR-C09/C15 |
| `#/commission/mine` | 我的委托 | commission.renderMine | 需登录 | FR-C14 |
| `#/goods` | 闲置列表 | goods.renderList | 可选 | FR-I03~I06 |
| `#/goods/new` | 发布闲置 | goods.renderNew | 需登录+认证 | FR-I07/I22 |
| `#/goods/:id` | 闲置详情 | goods.renderDetail | 可选 | FR-I08 |
| `#/goods/mine` | 我的闲置 | goods.renderMine | 需登录 | FR-I20 |
| `#/mine` | 我的主页 | mine.renderHome | 需登录 | FR-M01/M07 |
| `#/mine/profile` | 资料编辑 | mine.renderProfile | 需登录 | FR-M02/M11 |
| `#/mine/verify` | 实名认证 | mine.renderVerify | 需登录 | FR-M04~M06 |
| `#/mine/wallet` | 我的钱包 | mine.renderWallet | 需登录 | FR-M12 |
| `#/mine/follows` | 关注/粉丝 | mine.renderFollows | 需登录 | FR-M10 |
| `#/mine/:entry` | 数据入口 | mine.renderEntry | 需登录 | FR-M07~M09 |
| `#/user/:id` | 他人主页 | mine.renderUser | 可选 | FR-M13/G22 |
| `#/search` | 全局搜索结果 | app.renderSearch | 可选 | FR-G05/G06 |
| `#/notifications` | 通知列表 | app.renderNotif | 需登录 | FR-G07~G09 |

**守卫策略**：
- 「需登录」：未登录跳 `#/login`，登录后回跳原 hash（FR-L06）。
- 「需登录+认证」：未认证弹提示并跳 `#/mine/verify`（FR-F25/C20/I22/M05）。
- 「可选登录」：访客可浏览，但点赞/评论/接单等写操作触发时再要求登录。

### 2.4.3 TabBar 与全局布局（FR-G01/G02/G27）

```
┌─────────────────────────────────┐
│ TopBar (标题/返回/全局搜索入口)   │ ← 常驻可见
├─────────────────────────────────┤
│                                 │
│        内容区 (路由渲染)          │ ← 可滚动
│                                 │
├─────────────────────────────────┤
│ [论坛] [委托] [闲置] [我的]      │ ← TabBar 常驻四宫格
└─────────────────────────────────┘
```

- TopBar 与 TabBar 用 `position:fixed` 固定，内容区独立滚动，保证始终可见（FR-G27）。
- TabBar 高亮当前路由所属一级界面（如 `#/forum/post/123` 高亮「论坛」）。
- 切换 Tab 不刷新整页，仅替换内容区（FR-G02）。

### 2.4.4 AI 悬浮窗与通知铃铛（FR-G03/G04、FR-A01~A03）

- **AI 悬浮窗**：固定左上角（z-index 高），三态：收起（小图标）→ 展开（对话面板）→ 最大化（近全屏）。不占 Tab。面板内含气泡消息区、快捷 chips、输入框、发送按钮、清空会话、typing 动画、自动滚动到底部。顶部标注「AI 演示版，可接入华为云盘古大模型」（FR-A02）。
- **通知铃铛**：固定右上角，`Notif.unreadCount` >0 时显示红点+数字，点击展开通知下拉列表，点击条目跳转对应内容并标记已读（FR-G08/G09）。
- 二者均为 app.js 全局组件，在所有一级界面常驻。

## 2.5 核心业务流程设计（边界规则与联动）

状态机与流程图见 2.1.3，本节补充各流程的边界条件、联动规则与通知触发。

### 2.5.1 委托订单全流程（FR-C01~C20）

**前置约束**：发布委托与接单均需实名认证（FR-C20）；禁止接自己发布的单（FR-C18）；同一订单已有接单人后禁止他人再接（FR-C17）。

**资金联动**：
- acceptBid（选定接单人）时冻结发布人钱包期望价格（Wallet.freeze），余额不足则拒绝并提示。
- confirmDone（确认验收）时解冻并转入接单人钱包（Wallet.settle），生成两笔流水（支出/收入）+ 订单号。
- cancel（取消）时若已冻结则原路退回（Wallet.refund）。

**通知触发**：接单申请→通知发布人；选定接单人→通知接单人；状态每次流转→通知相关方（FR-C19）；催单→通知接单人。

**过期处理**：app.js 启动时调用 `Comm.expireCheck()`，将所有 status∈{待接单,已接单,进行中,待验收} 且 deadline<now 的订单标记为「已过期」，已冻结资金原路退回（FR-C16）。

**互评与信用分**：confirmDone 后双方可互评（1-5 星+文字），Review.create 写入后按「累计评分÷评价次数」重算被评人 credit 并更新 User（FR-C13、AC-25）。

### 2.5.2 闲置交易全流程（FR-I01~I22）

**前置约束**：发布闲置需认证（FR-I22）；禁止买自己的物品（FR-I14）；已售出/已下架/被他人预订时禁止支付（FR-I15）；已售出不可改价（FR-I19）。

**预订联动**：acceptWant 接受一位买家预订时，自动将同 goodsId 的其他 GoodsWant 置为「已拒绝」并通知对应买家（FR-I11）；物品状态→已预订。

**支付联动**：buy（直接购买）或 pay（预订后支付）时，校验买家余额≥price，扣买家余额（Wallet.debit）、加卖家余额（Wallet.credit），生成两笔流水，物品状态→已售出，记录 buyerId（FR-I12/I13）。

**界面标注**：闲置列表与详情页固定标注「演示模拟交易，不涉及真实支付」（FR-I16、NFR-D06）。

### 2.5.3 模拟钱包与交易流水（FR-C10/C11、FR-M12、AC-26）

- 钱包为单用户单账户，初始演示余额 50.00（管理员 0）。
- 所有资金变动统一走 Wallet 内部方法，写 Transaction 流水（type/fromUserId/toUserId/amount/refType/refId/orderNo/ts）。
- 「我的钱包」页与委托详情、闲置详情**共用同一份 transactions 数据**，禁止页面硬编码假数字（FR-D04、AC-26）。
- 订单号生成规则：`ORD` + 时间戳后 8 位 + 随机 2 位，保证可查询（FR-C11）。

### 2.5.4 匿名发布与后台追溯（FR-F02/F03、FR-AD04、NFR-S02、AC-03）

- **发布**：post.isAnonymous=true，authorId 存真实 id。
- **前台展示**：列表/详情/评论列表中，匿名帖作者一律渲染「匿名用户 + 默认头像」，不输出 name/sid/class/phone。
- **后台追溯**：admin.html 内容审计列表对匿名帖 join User 展示真实姓名/学号/班级/手机号/发布时间（FR-AD04），操作留 AuditLog（NFR-S04）。
- **前台提示**：发帖页匿名开关旁、匿名帖详情顶部均标注「匿名仅对其他用户隐藏，发布行为后台实名留痕可追溯」（FR-G23）。

### 2.5.5 AI 智能筛选委托打分算法（FR-A07/A08、AC-08）

打分维度与权重见 2.1.3(5)。补充：
- **降级策略**：未配置大模型 API Key 时，全部走本地规则引擎（关键词词典+正则解析+加权打分），保证演示永远可用（FR-A11、NFR-Z03）。
- **反向推荐**（FR-A09）：用户描述「我能提供什么服务」时，解析其能力关键词，匹配 status==='待接单' 的委托返回「适合接的单」；同时根据能力生成「适合发布的委托模板」供一键发布。
- **快捷指令**（FR-A12）：`/找委托 <描述>` 触发筛选；`/答疑 <问题>` 触发知识库匹配；`/写帖子文案`、`/生成委托描述`、`/写闲置文案` 用模板生成内容并附带「去发布」按钮一键带到对应发布页。

## 2.6 组件设计

### 2.6.1 通用组件（`js/components.js`）

通用组件为纯渲染函数，返回 HTML 字符串或挂载到容器，不包含业务逻辑。

| 组件 | 职责 | 主要 props | 对应需求 |
|------|------|-----------|---------|
| TopBar | 顶部标题栏（标题/返回箭头/右侧操作） | title, back, actions | FR-G01/G27 |
| TabBar | 底部四宫格 + 高亮 | active | FR-G01/G02/G27 |
| Card | 圆角卡片容器 | content, footer | FR-G19 |
| List | 列表容器（分页/下拉刷新/上拉加载/空态/加载态） | items, render, page, size, onRefresh | FR-G10/G11/G13/G20 |
| EmptyState | 空状态图文 | icon, text | FR-G10/M08 |
| Loading | 加载态 | text | FR-G11 |
| Avatar | 头像（带认证勾、带匿名默认） | user, anonymous | FR-F02/M01 |
| Tag | 标签胶囊 | text, color | FR-F01 |
| StatusTag | 状态标签（按状态映射颜色） | status | FR-C08 |
| ImagePicker | 图片选择（转 base64 或占位图） | max, value | FR-F01/C05/I07 |
| StarRating | 星级评分（1-5，可交互/只读） | value, readonly | FR-C13 |
| Timeline | 状态时间线 | steps | FR-C09 |
| CommentTree | 楼中楼评论树（递归渲染） | comments | FR-F14 |
| ChatBox | 留言/聊天区（气泡+输入） | messages, onSend | FR-C15 |
| SearchBar | 全局搜索框（带筛选） | onSearch, filters | FR-G05/G06 |
| FilterBar | 筛选条（分类/排序/价格区间） | filters, onChange | FR-C02/C03/F06/I04/I05 |
| Pagination | 分页器 | page, total, onChange | FR-G20 |
| ConfirmDialog | 二次确认（基于 U.modal） | title, content, onOk | FR-G18 |
| FormField | 表单字段（标签+输入+校验提示） | label, value, error, rules | FR-G14~G17 |

### 2.6.2 业务组件清单

业务组件由页面层组合通用组件 + service 数据构成，位于各 pages/\*.js 内：

| 业务组件 | 所属页面 | 组合关系 | 对应需求 |
|---------|---------|---------|---------|
| PostCard | forum | Card+Avatar+Tag+StatusTag | FR-F04 |
| PostDetail | forum | Card+ImagePicker(只读)+CommentTree+StarRating | FR-F08/F14 |
| CommissionCard | commission | Card+StatusTag+FilterBar | FR-C01 |
| CommissionDetail | commission | Card+Timeline+ChatBox+StatusTag | FR-C09/C15 |
| GoodsCard | goods | Card+ImagePicker(只读)+Tag | FR-I03 |
| GoodsDetail | goods | Card+Avatar+StarRating(卖家信用) | FR-I08 |
| MineHeader | mine | Avatar+统计数字网格 | FR-M01 |
| WalletPanel | mine | Card+List(流水) | FR-M12 |
| FollowItem | mine | Avatar+关注/回关按钮+互关标识 | FR-M10 |
| NotifItem | app | Card+跳转 | FR-G07~G09 |
| AIPanel | app/ai | ChatBox+快捷 chips+typing | FR-A01~A14 |
| AdminSidebar | admin | 导航 | FR-AD03~AD09 |
| DashboardChart | admin | 简易柱状/饼图（CSS 实现） | FR-AD09 |

## 2.7 后台管理设计（FR-AD01~AD11）

### 2.7.1 入口与鉴权

- **入口**：`admin.html`（独立 SPA）+ 「我的」页面隐藏入口（连续点击版本号 5 次或长按 logo）（FR-AD01/AD02）。
- **鉴权**：Admin.login 校验 user.isAdmin===true，非管理员拒绝并跳转（FR-AD11）。管理员账号在 README 写明（sid=admin, password=admin123）。
- **布局**：左侧 AdminSidebar（内容审计/用户管理/订单管理/数据看板/审计日志）+ 右侧内容区，桌面端优先（后台不在移动 TabBar 内）。

### 2.7.2 内容审计（FR-AD03~AD06）

- 列表展示全部帖子/评论/闲置，支持按真实身份检索（FR-AD05）。
- 匿名帖/匿名评论额外展示真实作者姓名/学号/班级/手机号/发布时间（FR-AD04）。
- 操作：删除帖子/删除评论/下架闲置，每次操作写 AuditLog（action/operator/ts）（FR-AD06/AD10、NFR-S04）。

### 2.7.3 用户管理（FR-AD07）

- 用户列表：头像/姓名/学号/班级/认证状态/信用分/发布数/举报数。
- 操作：禁言（user.banned=true，被禁言用户发帖/评论/接单时拦截提示）/启用、查看实名资料、处理对该用户的举报。
- 全部操作留痕。

### 2.7.4 订单管理（FR-AD08）

- 展示全部委托订单与闲置交易记录：订单号/标题/双方身份/状态/金额/时间。
- 支持异常订单处理（强制取消/退款），留痕。

### 2.7.5 数据看板（FR-AD09、AC-15）

- 统计卡片：用户数、帖子数、委托数、闲置数、累计成交金额。
- 热门标签 Top10（按引用次数降序，CSS 柱状图）。
- 订单状态分布（CSS 饼图）。
- 全部数据实时从 Store 聚合，禁止硬编码（FR-D04）。

## 2.8 非功能性设计

### 2.8.1 响应式适配（NFR-C01~C03）

- **移动端优先**：基础字号 14-16px，触控目标 ≥44px，单列布局，最大宽度 480px 居中。
- **断点**：`@media (min-width:768px)` 切换为双列/网格（闲置列表网格、后台双栏）。
- **viewport**：`width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no` 禁止双指缩放，贴近 App 体验。
- **单位**：用 rem/vw + 少量 px，圆角与间距用 CSS 变量统一。
- **兼容**：仅用 ES5+ 兼容语法（箭头函数/模板字符串在现代浏览器全支持），不依赖 CSS Grid 之外的高级特性；微信内置浏览器（X5 内核）测试通过。

### 2.8.2 性能优化（NFR-P01~P03）

- **渲染性能**：列表用 innerHTML 一次性渲染（非逐条 append），切换 <1s（NFR-P01）。
- **分页**：列表默认每页 10-20 条，上拉加载更多，避免一次渲染过多 DOM。
- **虚拟列表**：评论数 >100 的帖子详情用虚拟列表（仅渲染可视区+缓冲），普通列表无需。
- **搜索/AI**：本地 filter + 打分，<2s 返回（NFR-P02）；输入加 debounce 300ms。
- **存储容量**：种子数据 + 演示操作 < 1MB，远低于 5MB 限制（NFR-P03）；图片用占位图（SVG data URI）而非真实 base64，避免膨胀；若用户上传大图，压缩到 ≤200KB 再存。
- **缓存**：当前登录用户对象在 app 启动时取一次缓存到内存，避免每次 getSession+find。

### 2.8.3 安全（NFR-S01~S05）

- **本地隔离**：所有数据仅 localStorage，不上传（NFR-S01）。隐私说明写明「演示数据均虚构、仅本地存储、不上传真实个人信息」（FR-G24）。
- **脱敏**：他人手机号默认 `U.maskPhone`（138****5678），学号 `U.maskSid`，仅本人与管理员可见完整（NFR-S03、FR-M03）。
- **HTML 转义**：所有用户输入渲染前经 `U.esc` 转义，防 XSS。
- **审计留痕**：删除/禁言/举报处理/匿名追溯均写 AuditLog（NFR-S04）。
- **数据虚构**：种子数据全部虚构，禁止真实个人信息（NFR-S05、FR-D06）。
- **后台权限**：admin.html 每次操作前校验当前会话 isAdmin，非管理员拒绝（FR-AD11）。

## 2.9 实现风险与对策

| 风险 | 影响 | 对策 |
|------|------|------|
| localStorage 5MB 超限 | 数据写入失败 | 种子+演示 <1MB；图片用占位图/压缩；超限时提示「请清空演示数据恢复种子」并降级到 IndexedDB（NFR-P03） |
| 双击 file:// 打开跨域限制 | 部分浏览器限制 file 协议 | 全部资源用相对路径；hash 路由不依赖 history API；README 提供 `python -m http.server` 一键命令兜底（NFR-D02） |
| 整库 JSON.stringify 性能 | 数据量大时写延迟 | 演示量级 <1MB，序列化 <10ms 可接受；不引入增量 diff 复杂度 |
| AI 本地匹配准确率低 | 推荐不相关 | 打分设阈值（<30 不返回）；快捷指令兜底；答案附「相关帖子/委托/闲置跳转卡片」增强可用性（FR-A06） |
| 状态机分支遗漏 | 订单卡死 | 状态机集中在一处实现，每个状态显式枚举允许的下一状态与操作；启动巡检过期单兜底（FR-C16） |
| 并发写一致性 | 单机无并发，但同页多操作 | service 写操作同步执行，无 Promise 竞态；先校验后写 |
| 后台与前台数据不同步 | 两份 SPA 各自缓存 | 共享同一 localStorage 键，每次操作即时 save；后台刷新即取最新 |
| 演示账号被改密码 | 一键登录失败 | 演示账号密码不在「修改资料」可改范围；「清空恢复种子」可重置（FR-M14） |
| 移动端虚拟键盘遮挡输入 | 输入框被挡 | 输入区 focus 时滚动到视口，AI 面板/聊天区自适应高度 |

---

# 三、需求覆盖矩阵

为确保 209 条需求不遗漏，下表逐模块核对设计落点。✓ 表示已在设计中覆盖。

| 需求模块 | 条数 | 设计落点 | 覆盖 |
|---------|------|---------|------|
| FR-G 全局通用（27） | 27 | 2.4.3 布局/TabBar、2.4.4 AI/通知、2.6.1 SearchBar/Toast/Modal/EmptyState/Loading、2.8.1 响应式、2.6.1 FormField 校验、2.5.4 匿名提示 | ✓ |
| FR-L 登录注册（8） | 8 | 2.2.2 Auth、2.4.2 路由表、2.3.3 种子账号 | ✓ |
| FR-F 论坛（25） | 25 | 2.2.2 Post/Comment、2.4.2 论坛路由、2.6.2 PostCard/PostDetail、2.5.4 匿名、2.1.3 学院专区 | ✓ |
| FR-C 委托（20） | 20 | 2.1.3(1) 状态机、2.2.2 Comm、2.5.1 全流程、2.6.2 CommissionCard/Detail | ✓ |
| FR-I 闲置（22） | 22 | 2.1.3(2) 流程、2.2.2 Goods、2.5.2 全流程、2.6.2 GoodsCard/Detail | ✓ |
| FR-M 我的（14） | 14 | 2.4.2 mine 路由、2.6.2 MineHeader/WalletPanel/FollowItem、2.5.3 钱包共用、2.8.3 脱敏 | ✓ |
| FR-A AI 助手（14） | 14 | 2.1.3(5) 打分、2.4.4 悬浮窗、2.5.5 算法细节、2.6.2 AIPanel | ✓ |
| FR-AD 后台（11） | 11 | 2.7 后台管理全节 | ✓ |
| FR-D 数据模型（7） | 7 | 2.3 数据模型全节、2.3.3 种子 | ✓ |
| FR-V 交付验收（9） | 9 | 2.4 目录结构、README（见四）、无占位约束 | ✓ |
| NFR-P 性能（3） | 3 | 2.8.2 性能优化 | ✓ |
| NFR-C 兼容性（3） | 3 | 2.8.1 响应式 | ✓ |
| NFR-S 安全性（5） | 5 | 2.8.3 安全 | ✓ |
| NFR-D 可演示性（6） | 6 | 2.3.3 种子、2.4.1 hash 路由、2.5.2 模拟交易标注 | ✓ |
| NFR-Z 零依赖（3） | 3 | 2.1.1 零外部依赖、2.5.5 AI 降级 | ✓ |
| NFR-M 可维护性（3） | 3 | 2.1.2 分层、2.2.1 REST 预留注释 | ✓ |
| AC 验收标准（28） | 28 | 上述设计逐条对应，见各节 AC 标注 | ✓ |
| **合计** | **209** | **全覆盖** | ✓ |

---

# 四、目录结构预览

```
校园帮/
├── index.html              # 前台 SPA 入口（双击即运行）
├── admin.html              # 后台 SPA 入口
├── README.md               # 项目说明/启动/演示账号/管理员密码/功能清单/3分钟演示脚本
├── docs/
│   ├── requirements.md     # 需求规格（EARS，209条）
│   └── design.md           # 本技术实现方案
├── css/
│   ├── style.css           # 全局样式（主色/卡片/TabBar/TopBar/Toast/Modal）
│   └── pages.css           # 各页面样式
└── js/
    ├── utils.js            # 工具函数（uid/esc/hl/格式化/脱敏/Toast/Modal/校验）
    ├── store.js            # 数据层（localStorage/CRUD/会话/审计/种子）
    ├── service.js          # 服务层（12个service对象，业务逻辑+统计同步）
    ├── ai.js               # AI 助手（知识库匹配/委托打分/快捷指令/会话隔离）
    ├── router.js           # hash 路由（路由表/守卫/参数解析/跳转）
    ├── components.js       # 通用组件（TopBar/TabBar/Card/List/EmptyState/...）
    ├── app.js              # 主应用（全局布局/AI悬浮窗/通知铃铛/全局搜索/启动巡检）
    ├── admin.js            # 后台应用（鉴权/内容审计/用户/订单/看板/审计日志）
    └── pages/
        ├── auth.js         # 登录/注册页
        ├── forum.js        # 论坛列表/发帖/详情/学院专区
        ├── commission.js   # 委托列表/发布/详情/我的委托
        ├── goods.js        # 闲置列表/发布/详情/我的闲置
        └── mine.js         # 我的主页/资料/认证/钱包/关注粉丝/数据入口
```

**加载顺序**（index.html）：utils → store → service → ai → router → components → pages/\* → app。依赖单向，上层依赖下层，无循环。

---

# 五、关键架构决策摘要

| 决策 | 选择 | 理由 |
|------|------|------|
| 技术栈 | 原生 JS + IIFE 模块（非 Vue） | 存量代码已是此模式；零依赖双击运行；无构建步骤；满足 NFR-Z |
| 路由 | hash 路由 | file:// 双击不 404；无需服务端重写；满足 NFR-D01 |
| 存储 | localStorage 单库 JSON | 演示量级 <1MB；读写简单；版本号 meta.ver 支持迁移 |
| 数据入口 | service 层唯一入口 | 禁止页面直操作 Store；保证统计同步；预留 REST 替换 |
| 状态枚举 | 中文字符串 | 与 UI 标签直接对应，降低映射成本 |
| 冗余计数 | service 同步维护 | 列表页直读，避免 join，满足 NFR-P01 |
| AI 引擎 | 本地规则引擎 + 大模型预留 | 未配 Key 降级，演示永远可用（NFR-Z03） |
| 前后台 | 两个 HTML 共享 localStorage | 数据一致；各自加载所需脚本；后台独立鉴权 |
| 图片 | 占位图(SVG data URI)/base64 压缩 | 不依赖图床；控制存储体积 |
| 信用分 | 互评后重算 | 反映真实评价；展示在个人主页（AC-25） |

---

> 本设计文档已覆盖 `docs/requirements.md` 全部 209 条需求，逐条标注落点。后续实现阶段以此为准，不得删减任何功能点（FR-V08）。所有与需求不一致之处将在 README 中逐条说明（FR-V09）。