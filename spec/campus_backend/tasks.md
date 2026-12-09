> 历史设计文档：项目已从 Supabase 迁移至 CloudBase PostgreSQL（30 张表 + auth_users），前端鉴权与数据访问统一走 txc-backend。文中 Supabase 相关内容仅作历史记录，不再代表当前实现。

# 校园帮 CampusHub · 多用户共享与公网部署 编码任务规划（tasks.md）

| 项目 | 内容 |
|---|---|
| 文档编号 | TASKS-CAMPUS-BACKEND-001 |
| 文档版本 | v1.0 |
| 生成日期 | 2026-11-27 |
| 上游依据 | `spec/campus_backend/spec.md`（152 条业务需求 + 60 条接口契约 API-01~API-60 + D-01~D-15）、`spec/campus_backend/design.md`（1701 行） |
| 改造目标 | 纯前端 + localStorage 单机版 → GitHub Pages 静态前端 + Supabase（Auth / PostgreSQL / RLS / Storage / Edge Functions）+ 多用户共享数据 |
| 已锁定结论 | Supabase 后端；学号映射 `<sid>@campus.local`；写操作全部走 Edge Function 或 SECURITY DEFINER RPC；资金走数据库事务函数；图片走 Storage；通知 30s 轮询；交易保持模拟；新增 `config.js/api.js/session.js`；页面最小改动；UI 视觉不变 |
| 任务规模 | **79 个代码任务**（T-P0-01 ~ T-P9-07）+ **10 项用户手动操作**（U-01 ~ U-10），分 6 个里程碑 |
| 交付边界 | 本文档只做任务规划；不包含代码实现，编码由后续实施任务执行 |

---

## 0. 规划约定

### 0.1 任务编号与阅读方式

| 标识 | 含义 | 示例 |
|---|---|---|
| `T-P<阶段>-<序号>` | 代码/配置类任务，由实施代理执行 | `T-P0-01` 建立迁移目录与扩展枚举 |
| `U-<序号>` | 必须由用户在 Supabase 控制台 / GitHub / 本地终端手动完成的事项 | `U-01` 创建 dev Supabase 项目 |
| `M1~M6` | 里程碑，每个里程碑由若干阶段组成，必须通过验证关卡才能进入下一里程碑 | `M3` = P3 委托资金闭环 |
| `前置` | 依赖的任务 ID 或用户事项 ID；未完成前置不得开始 | `前置：T-P0-05、U-04` |

每个任务固定包含 6 个字段：**所属阶段 / 优先级 / 工作量 / 前置 / 涉及文件 / 实现要点 / 验收标准**。验收标准一律可执行：页面操作、`curl` 请求、SQL 查询或控制台检查。

### 0.2 优先级与工作量档位

| 优先级 | 判定标准 | 处理要求 |
|---|---|---|
| 高（Must） | 阻塞后续任务、涉及资金/Auth/RLS/数据安全 | 必须完成并通过验证关卡 |
| 中（Should） | 功能闭环必需，但不阻塞其他模块 | 随阶段完成，可延后到里程碑内 |
| 低（Could） | 体验增强、可选能力、演示数据 | 资源紧张时可降级或关闭开关 |

| 工作量 | 含义 | 参考 |
|---|---|---|
| S | ≤ 0.5 人日 | 单文件、单函数、少量改动 |
| M | 0.5 ~ 1.5 人日 | 1 个 Edge Function + 1 组 SQL，或单页接线 |
| L | 1.5 ~ 3 人日 | 多表事务 + 幂等 + 并发验证，或整页改造 |

### 0.3 完成定义（DoD）

任一任务只有同时满足以下 4 条才可勾选完成：

1. **代码就位**：涉及文件已创建/修改，且在 `git status` 中可见；SQL 迁移可通过 Supabase SQL Editor 或 `supabase db push` 重复执行不报错。
2. **验收可复现**：任务「验收标准」中的命令/操作已实际执行，结果与预期一致，并在 PR 描述或提交信息中记录证据（SQL 结果截图、curl 输出、页面截图）。
3. **无密钥泄漏**：`js/` 与 `config.js` 中不含 `service_role`、`sk-`、AI Key、管理员初始密码；错误响应不含堆栈。
4. **视觉不变**：涉及页面时，375px 视口无横向滚动，白卡 / 胶囊标签 / `#7b61ff` 主色不变，不出现默认全紫色按钮。

### 0.4 执行顺序图

```mermaid
graph TD
  U01[U-01 dev 项目] --> T01[T-P0-01 迁移/枚举]
  T01 --> T02[T-P0-02 核心账号表]
  T01 --> T03[T-P0-03 业务表]
  T02 --> T04[T-P0-04 约束/索引/触发器]
  T03 --> T04
  T04 --> T05[T-P0-05 RLS 函数与策略]
  T05 --> T06[T-P0-06 脱敏/匿名视图]
  T06 --> T07[T-P0-07 资金事务原语]
  T05 --> T08[T-P0-08 Edge 共享库]
  T08 --> T09[T-P0-09 health]
  T08 --> T10[T-P0-10/11/12 认证三件套]
  T02 --> T13[T-P0-13 管理员初始化脚本]
  T09 --> T14[T-P0-14/15/16 前端底座]
  T10 --> T14
  T13 --> T14
  T14 --> T17[T-P0-17/18/19 前端骨架]
  T17 --> T20[T-P0-20 P0 联调与安全冒烟]
  T20 --> M1{M1}
  M1 --> P1[P1 只读浏览 T-P1-01~08]
  P1 --> M1
  M1 --> P2[P2 论坛写入 T-P2-01~07]
  P2 --> M2{M2}
  M2 --> P3[P3 委托与钱包 T-P3-01~09]
  P3 --> M3{M3}
  M3 --> P4[P4 闲置与支付 T-P4-01~07]
  P4 --> M4{M4}
  P2 --> P5[P5 我的与通知 T-P5-01~06]
  P4 --> P5
  P5 --> M4
  P3 --> P6[P6 管理后台 T-P6-01~06]
  P4 --> P6
  P6 --> M5{M5}
  M5 --> P7[P7 迁移与降级 T-P7-01~05]
  P1 --> P7
  P2 --> P7
  P7 --> M6{M6}
  M5 --> P8[P8 AI 与上传 T-P8-01~04]
  P3 --> P8
  P8 --> M6
  M6 --> P9[P9 加固与上线 T-P9-01~07]
```

### 0.5 里程碑与并行建议

| 里程碑 | 组成阶段 | 达成标志 | 可并行任务 |
|---|---|---|---|
| **M1** | P0 + P1 | 公网可打开、可注册登录、游客可浏览四类内容 | P0-02 与 P0-03 并行；P0-08/10/11/12 并行；P0-14/15/16 与后端并行；P1-03~06 四页并行 |
| **M2** | P2 | 论坛多用户共享闭环（发帖/点赞/评论/收藏/举报/通知） | P2-01~04 后端并行；P2-05 前端串行 |
| **M3** | P3 | 委托资金闭环（冻结/结算/退款/评价并发正确） | P3-01/02/07 并行；P3-03/05 必须串行（共用钱包锁） |
| **M4** | P4 + P5 | 闲置交易与个人中心闭环 | P4-01/02/05 并行；P5-01/02 与 P4 前端并行 |
| **M5** | P6 | 后台可运营、可审计、越权返回 403 | P6-01~05 五个后端视图并行；P6-06 前端串行 |
| **M6** | P7 + P8 + P9 | 迁移幂等、AI/上传可用、加固与上线验收通过 | P7 与 P8 并行；P9-01/03/04 可并行 |

**工期估算（1 名全栈，含联调）**：P0 约 8~12 人日，P1 3~4，P2 3~4，P3 6~8，P4 4~5，P5 3~4，P6 4~5，P7 3~4，P8 2~3，P9 4~6，合计 **40~55 人日**。

---

## 1. 用户手动操作清单（代码代理无法完成）

> 以下事项涉及外部平台控制台、密钥输入、仓库权限或付费套餐，**必须由用户本人完成**。代码代理可以给出逐步指引并读取/校验产物，但不得代替用户输入密码与密钥。所有密钥只保存在用户本地密码管理器或 Supabase 控制台，不写入仓库。

| 编号 | 事项 | 时机 | 操作位置 | 需交付给实施方的产物 | 阻塞任务 |
|---|---|---|---|---|---|
| U-01 | 创建 **dev** Supabase 项目 | 开工前 | Supabase Dashboard → New project | Project URL、anon key、region、数据库密码（自行保存） | T-P0-01 起全部后端任务 |
| U-02 | 创建 **prod** Supabase 项目 | M1 前 | 同上，选择同一 region | prod Project URL、prod anon key | T-P9-06、T-P9-07 |
| U-03 | 配置 Auth | P0 期间 | Authentication → Providers / Settings | 关闭 Email 自助注册、开启 Email+Password、access 1h / refresh 30d、关闭匿名登录的截图确认 | T-P0-10~12 |
| U-04 | 配置 Edge Function Secrets | P0 期间 | Project Settings → Edge Functions → Secrets | `SERVICE_ROLE_KEY`、`ALLOWED_ORIGINS`、`CAMPUS_EMAIL_DOMAIN=campus.local`、`AI_API_KEY`（可选）已保存的确认 | T-P0-08~12、T-P8-01 |
| U-05 | 创建 Storage 桶 `campus-media` | M1 前 | Storage → New bucket | 桶名、公开读确认、5MB 与 MIME 白名单配置完成确认 | T-P8-03 |
| U-06 | 创建 GitHub 仓库并开启 Pages | M1 前 | GitHub → New repository → Settings → Pages | 仓库是否 Public、Pages 源分支（main/root）、预期访问地址 `https://<user>.github.io/<repo>/` | T-P9-06、T-P0-20 公网联调 |
| U-07 | 启用 `pg_cron` / `pg_net` | M3 前 | Database → Extensions | 扩展状态 enabled 的截图/确认 | T-P3-09、T-P9-04 |
| U-08 | 执行管理员初始化脚本 | M1 前 | 本地终端（Node 18+） | 管理员学号、一次性初始密码（自行保存，勿提交）；`profiles.role=admin` 的查询结果 | T-P0-13、T-P6-06 |
| U-09 | 可选：Cloudflare Worker / 自定义域名 / AI Key / 备份套餐 | M6 前决策 | Cloudflare、域名服务商、AI 平台、Supabase Billing | 是否启用网关、域名、AI 模型名与 Key、是否启用 PITR 的书面确认 | T-P9-02、T-P8-01、T-P9-04 |
| U-10 | 隐私说明与数据合规确认 | M6 前 | 线下确认 | 是否接受 GitHub Pages + Supabase 的跨境数据流；隐私说明由谁发布 | T-P9-07 |

### 1.1 分步操作指引（用户照做即可）

**U-01 创建 dev Supabase 项目**

1. 打开 <https://supabase.com/dashboard>，用邮箱登录。
2. 点击 **New project**，Organization 选默认，Name 填 `campushub-dev`，Database Password 点 **Generate a password** 并立即存入密码管理器。
3. Region 选择离你最近的区域（如 `Southeast Asia (Singapore)`），Plan 选 Free，点击 **Create new project**，等待 2~3 分钟。
4. 进入项目后打开 **Project Settings → API**，复制 **Project URL** 与 **anon public** key，填入交付清单（不要复制 service_role 到聊天/文档）。
5. 打开 **Project Settings → Database**，确认数据库密码已保存；后续本地脚本用 `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` 环境变量，不写入仓库。

**U-02 创建 prod 项目**：重复 U-01，Name 填 `campushub-prod`，区域与 dev 相同；**不要**与 dev 共用项目。

**U-03 配置 Auth**

1. **Authentication → Providers → Email**：Enable Email provider 打开，**Confirm email 关闭**（学号合成邮箱不需要真实收信）。
2. **Authentication → Settings**：确认 **Allow new users to sign up = OFF**（注册统一走 `auth-register` Edge Function 的 service_role 创建，避免绕过学号/手机号校验）。
3. 同一页把 **JWT expiry** 设为 `3600` 秒，**Refresh token reuse interval** 保持默认轮换。
4. **Authentication → Settings → Anonymous sign-ins** 关闭。

**U-04 配置 Edge Secrets**

1. **Project Settings → Edge Functions → Secrets → Add new secret**。
2. 依次添加：`SERVICE_ROLE_KEY`（值取自 Project Settings → API 的 service_role，绝密）、`ALLOWED_ORIGINS`（`https://<user>.github.io,http://localhost:8080,http://127.0.0.1:8080`）、`CAMPUS_EMAIL_DOMAIN`（`campus.local`）。
3. 可选：`AI_API_KEY`、`AI_MODEL`、`AI_BASE_URL`。
4. 确认列表中密钥名称齐全；**不要**把值贴到代码、issue 或聊天中。

**U-05 创建 Storage 桶**

1. **Storage → New bucket**，Name 填 `campus-media`，**Public bucket 打开**（图片公开读）。
2. 进入桶的 **Policies**，按 `post/{userId}/...`、`goods/{userId}/...`、`avatar/{userId}...` 路径限制写操作仅本人（策略由 T-P8-03 提供 SQL，用户只需执行/确认）。
3. **Settings → Upload limits**：单文件 5MB；MIME 限 `image/jpeg,image/png,image/webp`。

**U-06 GitHub 仓库与 Pages**

1. 在 GitHub 新建仓库（建议 Public；免费账号私有仓库无法使用 Pages）。
2. 本地执行 `git remote add origin https://github.com/<user>/<repo>.git`，推送 `main`。
3. **Settings → Pages → Source** 选 `Deploy from a branch`，Branch 选 `main`，目录选 `/ (root)`，Save。
4. 等待 1~5 分钟，访问 `https://<user>.github.io/<repo>/`；把该地址加入 U-04 的 `ALLOWED_ORIGINS`。

**U-07 启用 pg_cron / pg_net**：**Database → Extensions**，搜索 `pg_cron` 与 `pg_net`，分别点 **Enable**；若套餐不支持，改为 Supabase Scheduled Functions（每天一次）并在交付清单标注。

**U-08 执行管理员初始化脚本**

1. 安装 Node 18+，在项目根目录执行 `npm i -D @supabase/supabase-js`（或使用脚本自带依赖）。
2. 设置环境变量（仅当前终端）：`SUPABASE_URL`、`SUPABASE_SERVICE_ROLE_KEY`、`ADMIN_SID`、`ADMIN_NAME`、`ADMIN_PHONE`。
3. 执行 `node scripts/create-admin.mjs`，脚本会输出一次性初始密码；立即保存到密码管理器。
4. 用该学号 + 密码调用 `POST /functions/v1/auth-login` 或打开 `admin.html` 登录，确认能进入后台。

**U-09 可选能力决策**：明确回答「是否启用 Cloudflare Worker 网关」「是否有自定义域名」「是否配置 AI Key」「是否启用 PITR/付费备份」。未确认时按默认：不启用 Worker、不启用自定义域名、AI 走本地规则、备份用免费层每日自动备份。

**U-10 合规确认**：确认演示期允许使用 GitHub Pages（境外）+ Supabase（境外），并在页面「关于」中加入隐私说明与数据删除入口。

---

## 2. 阶段 P0：基础设施与认证骨架

### 2.1 阶段目标与范围

建立 Supabase 数据库结构、RLS 安全边界、认证链路与前端基础设施，使「注册 → 登录 → 刷新页面保持会话 → 登出」在公网可用，并让后续所有页面具备异步数据获取能力。**不包含**任何业务列表/写入页面的完整接线（属于 P1/P2）。

### 2.2 任务清单

#### T-P0-01 建立迁移目录、扩展与枚举

- **所属阶段**：P0 ｜ **优先级**：高 ｜ **工作量**：S ｜ **前置**：U-01
- **涉及文件**：
  - `supabase/migrations/20261127000100_extensions_enums.sql`（新建）
  - `supabase/config.toml`（新建，可选，用于本地 CLI）
- **实现要点**：
  1. 启用扩展 `pgcrypto`、`pg_trgm`、`uuid-ossp`（若平台已内置则不重复报错）。
  2. 建立枚举：`commission_status`（待接单/已接单/进行中/待验收/已完成/已取消/已过期）、`bid_status`（待选/选中/未选中）、`goods_status`（在售/已预订/已售出/已下架）、`want_status`（待处理/已接受/已拒绝）、`notification_type`、`transaction_type`、`report_status`、`target_type`、`user_role`。
  3. 建立公共函数：`set_updated_at()` 触发器函数、`now_ms()` 辅助函数、`mask_phone(text)`、`mask_sid(text)`。
  4. 全部语句使用 `if not exists` / `do $$ ... exception when duplicate_object` 形式，保证可重复执行。
- **验收标准**：
  - 在 Supabase SQL Editor 连续执行两次脚本，第二次无报错。
  - `select enum_range(null::commission_status);` 返回 7 个值。
  - `select mask_phone('13800001111');` 返回 `138****1111`。

#### T-P0-02 建立核心账号与基础设施表

- **所属阶段**：P0 ｜ **优先级**：高 ｜ **工作量**：M ｜ **前置**：T-P0-01
- **涉及文件**：`supabase/migrations/20261127000200_core_tables.sql`（新建）
- **实现要点**：
  1. 建表 `profiles`（`id uuid pk references auth.users(id)`、`name`、`sid unique`、`class_name`、`phone`、`college_id`、`verified`、`role user_role default 'user'`、`banned`、`banned_reason`、`credit int default 80 check 0..100`、`bio`、`avatar_url`、`legacy_id unique`）。
  2. 建表 `wallets`（`user_id pk`、`balance numeric(12,2) check >=0`、`frozen numeric(12,2) check >=0`、`version int default 0`、`updated_at`）。
  3. 建表 `sessions`、`login_attempts`、`idempotency_keys`、`feature_flags`、`colleges`、`migration_runs`、`legacy_map`、`notification_outbox`。
  4. 所有金额字段统一 `numeric(12,2)`；所有时间字段统一 `timestamptz default now()`。
- **验收标准**：
  - 查询 `information_schema.tables`，上述 10 张表全部存在。
  - `insert into profiles(sid,credit) values('20219999',120)` 被 check 约束拒绝。
  - 同一 `sid` 插入两次，第二次返回唯一约束冲突。

#### T-P0-03 建立业务领域表

- **所属阶段**：P0 ｜ **优先级**：高 ｜ **工作量**：L ｜ **前置**：T-P0-01、T-P0-02
- **涉及文件**：`supabase/migrations/20261127000300_business_tables.sql`（新建）
- **实现要点**：
  1. 建表：`posts`、`comments`、`likes`、`collections`、`follows`、`commissions`、`bids`、`goods`、`wants`、`messages`、`notifications`、`transactions`、`reviews`、`reports`、`audit_logs`、`ai_knowledge`。
  2. 按 design 2.3.3 映射字段：`description` 对应页面 `desc`、`class_name` 对应 `class`、`is_read` 对应 `read`、`from_user/to_user` 对应 `from/to`；保留 `legacy_id`、`migration_key`。
  3. `commissions.timeline` 使用 `jsonb`；`posts.tags`、`images` 使用 `text[]`；计数列默认 0 且 `check >=0`。
  4. 建表只做结构与类型，唯一约束/索引/触发器放到 T-P0-04。
- **验收标准**：
  - `select table_name from information_schema.tables where table_schema='public' order by 1;` 至少返回 26 张表。
  - `select column_name from information_schema.columns where table_name='commissions';` 含 `description`、`order_no`、`frozen_amount`、`timeline`。
  - 插入一条 `commissions.price=-1` 的记录被拒绝。

#### T-P0-04 建立唯一约束、索引、计数与审计触发器

- **所属阶段**：P0 ｜ **优先级**：高 ｜ **工作量**：L ｜ **前置**：T-P0-03
- **涉及文件**：`supabase/migrations/20261127000400_constraints_indexes.sql`（新建）
- **实现要点**：
  1. 唯一约束：`likes(user_id,target_type,target_id)`、`collections(...)`、`follows(follower_id,followee_id)`、`bids(commission_id,user_id)`、`bids(commission_id) where status='选中'`（部分唯一）、`wants(goods_id,user_id) where status='待处理'`、`reviews(commission_id,from_user)`、`transactions(order_no,type,from_user,to_user)`、`notifications.dedupe_key`。
  2. 索引：`posts(created_at desc)`、GIN `posts(tags)`、`commissions(status,deadline)`、`goods(status,created_at desc)`、`notifications(user_id,is_read,created_at desc)`、`audit_logs(created_at desc)`、`transactions(order_no)`。
  3. 计数触发器：`likes` 增删 → `posts.like_count` / `comments.like_count`；`collections` 增删 → 对应对象 `collect_count`；`comments` 增删 → `posts.comment_count`；`notifications` 不维护计数。
  4. `audit_logs` 只追加：撤销 `UPDATE/DELETE`，并加 `before update or delete` 触发器抛错。
- **验收标准**：
  - 同一委托插入两条 `status='选中'` 的 bid，第二条失败。
  - `insert into likes` 两次相同用户/对象，第二次失败；`posts.like_count` 只 +1。
  - `update audit_logs set action='x'` 返回错误（触发器或权限拒绝）。
  - 删除一条帖子后，其评论被级联删除，`select count(*) from comments where post_id=...` 为 0。

#### T-P0-05 落地 RLS 函数与策略矩阵

- **所属阶段**：P0 ｜ **优先级**：高 ｜ **工作量**：L ｜ **前置**：T-P0-04
- **涉及文件**：`supabase/migrations/20261127000500_rls_policies.sql`（新建）
- **实现要点**：
  1. 函数：`is_admin()`（读取 JWT `app_metadata.role`）、`is_verified()`（本人 `verified=true` 且 `banned=false`）、`is_participant(commission_id)`、`is_trade_party(goods_id)`；均 `SECURITY DEFINER STABLE SET search_path=public,pg_temp`，并对 `anon` 撤销执行。
  2. 对全部表 `enable row level security`，先 `revoke all`，再按 design 2.3.5 策略矩阵授予：公开表给 `anon, authenticated` 仅 `select`；本人表给 `authenticated` 按 `auth.uid()` 过滤的 `select`；写权限仅通过函数（表级不授予 `insert/update/delete`）。
  3. `profiles`：非本人只能读 `public_profiles` 视图（T-P0-06），本人可读完整行；`wallets/transactions/notifications/sessions/login_attempts` 仅本人 `select`。
  4. `feature_flags/migration_runs/legacy_map` 仅管理员或本人读；`audit_logs` 仅管理员 `select`。
- **验收标准**：
  - 用普通用户 A 的 JWT 查询 `select * from wallets;` 只返回 A 的行。
  - 用 A 的 JWT 执行 `update profiles set role='admin' where id=auth.uid();` 影响 0 行或报权限错误。
  - 用 A 的 JWT 查询 `select * from audit_logs;` 返回 0 行。
  - 未登录（anon key）查询 `select * from notifications;` 返回 0 行。

#### T-P0-06 建立脱敏视图与匿名裁剪视图

- **所属阶段**：P0 ｜ **优先级**：高 ｜ **工作量**：M ｜ **前置**：T-P0-05
- **涉及文件**：`supabase/migrations/20261127000600_views.sql`（新建）
- **实现要点**：
  1. `public_profiles`：输出 `id,name,sid_masked,phone_masked,college,verified,credit,bio,avatar_url,role?`；`role/banned` 不对普通用户输出；本人访问完整值走 `GET /api/users/me`。
  2. `post_feed`：当 `anonymous=true` 且访问者既非作者也非管理员时，输出 `author_id=null`、`author_name='匿名用户'`、`author_avatar=null`。
  3. `goods_public`：`contact` 仅 `is_trade_party(id)` 或卖家可见，其他人为 `null`。
  4. 视图使用 `security_invoker=true`（或等价方式）确保底层 RLS 仍生效。
- **验收标准**：
  - 匿名帖在 `post_feed` 中 `author_id is null`；作者本人查询返回真实 `author_id`。
  - 非交易双方查询 `goods_public` 的 `contact` 为空字符串或 null，双方可见。
  - 他人主页接口返回的手机号为 `138****1111` 形式。

#### T-P0-07 实现资金事务原语（记账、冻结、解冻、划转）

- **所属阶段**：P0 ｜ **优先级**：高 ｜ **工作量**：L ｜ **前置**：T-P0-06
- **涉及文件**：`supabase/migrations/20261127000700_wallet_functions.sql`（新建）
- **实现要点**：
  1. `wallet_apply(p_user uuid, p_delta numeric)`：`select ... for update` 锁钱包，校验 `balance + delta >= 0`，更新余额与 `version`。
  2. `wallet_freeze(p_user,p_amount)`：可用减、冻结加，校验可用余额充足；`wallet_unfreeze` 反向。
  3. `wallet_transfer(p_from,p_to,p_amount,p_order_no,p_type)`：双方钱包按固定顺序加锁（先按用户 ID 排序），更新余额并返回双方 `balance_after`；流水写入由调用方在事务内完成。
  4. 所有函数 `SECURITY DEFINER`，显式 `auth.uid()` 校验（或仅允许 service_role/受信函数调用），失败抛 `INSUFFICIENT_BALANCE`。
- **验收标准**：
  - `select wallet_apply('<user>', -999999);` 报错且余额不变。
  - 并发 20 次对同一钱包执行 `wallet_apply(-10)`（余额仅够 10 次），成功次数为 10，余额为 0，不为负。
  - `wallet_freeze` 后 `balance` 减少、`frozen` 增加，两者之和不变。

#### T-P0-08 建立 Edge Function 共享库（CORS、响应、鉴权、日志、校验）

- **所属阶段**：P0 ｜ **优先级**：高 ｜ **工作量**：M ｜ **前置**：T-P0-05
- **涉及文件**：
  - `supabase/functions/_shared/cors.ts`（新建）
  - `supabase/functions/_shared/response.ts`（新建）
  - `supabase/functions/_shared/auth.ts`（新建）
  - `supabase/functions/_shared/logger.ts`（新建）
  - `supabase/functions/_shared/validate.ts`（新建）
  - `supabase/functions/_shared/idempotency.ts`（新建）
- **实现要点**：
  1. `cors.ts` 读取 `ALLOWED_ORIGINS`，精确匹配 `Origin`；未命中返回 403 且不返回 `Access-Control-Allow-Origin`；处理 `OPTIONS` 预检。
  2. `response.ts` 统一成功 `{data,requestId}` / 列表 `{data,page,requestId}` / 错误 `{code,message,requestId,details?}`；`X-Request-Id` 回传；生产不返回堆栈。
  3. `auth.ts` 校验 `Authorization: Bearer`，解析 `sub` 与 `app_metadata.role`；拒绝 `?token=`；查询 `profiles.banned/verified` 供写接口使用。
  4. `logger.ts` 输出结构化 JSON（时间、requestId、userId、接口、耗时、结果码），对密码/token/完整手机号学号脱敏。
  5. `validate.ts` 提供 `requireFields/assertSid/assertPhone/assertIntRange/assertEnum`；`idempotency.ts` 读写 `idempotency_keys`（24h）。
- **验收标准**：
  - 用 `curl -H 'Origin: https://evil.example'` 请求任一函数，预检返回 403 且无 ACAO 头。
  - 用白名单 Origin 请求，返回 `Access-Control-Allow-Origin` 与 `X-Request-Id`。
  - 故意触发校验错误，响应为 `{code:'VALIDATION_ERROR',message,requestId}`，无堆栈。

#### T-P0-09 实现健康检查函数

- **所属阶段**：P0 ｜ **优先级**：高 ｜ **工作量**：S ｜ **前置**：T-P0-08
- **涉及文件**：`supabase/functions/health/index.ts`（新建）
- **实现要点**：
  1. 公开接口，无需 JWT；执行 `select 1` 检查数据库连通性。
  2. 返回 `{data:{status:'ok',db:'ok',version,time}}`；数据库失败返回 503 `DB_UNAVAILABLE`。
  3. 不做任何写操作，不暴露连接串。
- **验收标准**：
  - `curl https://<ref>.supabase.co/functions/v1/health` 返回 200 且 `db:'ok'`。
  - 在环境变量中临时填错数据库相关配置（或在 SQL 中模拟失败）时返回 503，且响应只含通用错误码与 requestId。

#### T-P0-10 实现注册函数 `auth-register`

- **所属阶段**：P0 ｜ **优先级**：高 ｜ **工作量**：L ｜ **前置**：T-P0-08、U-03、U-04
- **涉及文件**：
  - `supabase/functions/auth-register/index.ts`（新建）
  - `supabase/migrations/20261127000800_register_function.sql`（新建，`register_profile_and_wallet()`）
- **实现要点**：
  1. 校验 `sid`（8~12 位数字）、`password`（≥6）、`phone`（11 位）、`name`/`class` 非空；`inviteCode` 当 `feature_flags.invite_required=true` 时必填且有效。
  2. 学号映射 `<sid>@campus.local`，用 service_role 调 Auth Admin API 创建用户并 `email_confirm=true`。
  3. 同一事务创建 `profiles`（`verified=false,role=user,credit=80`）与 `wallets`（初始演示余额读 `feature_flags`，默认 0）；同一手机号最多 3 个账号。
  4. 写审计 `action='register'`；Auth 创建失败时回滚资料并返回 `INTERNAL_ERROR`。
  5. 返回 `{user,accessToken,refreshToken}`，`user` 字段用 camelCase 且不含密码。
- **验收标准**：
  - `POST /functions/v1/auth-register` 传入合法数据 → 200，返回双令牌；`select count(*) from profiles where sid='...'` = 1。
  - 重复学号 → 409 `DUPLICATE`；第 4 个账号绑定同一手机号 → 409 `PHONE_LIMIT_EXCEEDED`；密码 5 位 → 400 `VALIDATION_ERROR`。
  - 响应与 `audit_logs` 中均无明文密码。

#### T-P0-11 实现登录函数 `auth-login`（禁言与锁定）

- **所属阶段**：P0 ｜ **优先级**：高 ｜ **工作量**：L ｜ **前置**：T-P0-10
- **涉及文件**：`supabase/functions/auth-login/index.ts`（新建）；如需辅助 SQL：`20261127000900_login_attempts.sql`（新建）
- **实现要点**：
  1. 先查 `profiles`：`banned=true` → 403 `ACCOUNT_BANNED`；`login_attempts.locked_until>now()` → 429 `ACCOUNT_LOCKED` 并返回剩余秒数。
  2. 用 anon key 调 `/auth/v1/token?grant_type=password` 校验合成邮箱 + 密码；失败则 `failed_count+1`，累计 5 次写 `locked_until=now()+15min`。
  3. 成功清零失败计数，写 `sessions`（IP、UA、expires_at），写 `audit_logs`（登录时间、IP），返回双令牌 + 用户摘要。
  4. 凭证错误统一返回 `INVALID_CREDENTIALS`，不区分「学号不存在/密码错误」。
- **验收标准**：
  - 正确凭证 → 200，`sessions` 新增 1 行，`audit_logs` 新增 1 条。
  - 连续 5 次错误密码 → 第 5 次返回 429 `ACCOUNT_LOCKED`；期间任何一次正确密码也返回 429。
  - 禁言账号登录 → 403 `ACCOUNT_BANNED`。

#### T-P0-12 实现刷新与会话落库、登出吊销

- **所属阶段**：P0 ｜ **优先级**：高 ｜ **工作量**：M ｜ **前置**：T-P0-11
- **涉及文件**：
  - `supabase/functions/auth-logout/index.ts`（新建）
  - `supabase/migrations/20261127001000_session_functions.sql`（新建，`revoke_session()`）
  - 前端刷新逻辑在 T-P0-15 的 `api.js` 中实现
- **实现要点**：
  1. 刷新：前端调 Supabase `${supabaseUrl}/auth/v1/token?grant_type=refresh_token`，成功写回 `Sess`；失败清会话。
  2. `auth-logout`：校验 JWT，调用 Auth Admin `logout`（吊销 refresh token），更新 `sessions.revoked=true, last_used_at=now()`，写审计。
  3. 刷新令牌只存哈希到 `sessions.refresh_token_hash`（可选，若平台不提供明文则只记会话元数据）。
  4. 拒绝 `?token=` 查询参数并写安全审计。
- **验收标准**：
  - 登出后使用旧 refresh token 调 `/auth/v1/token?grant_type=refresh_token` → 401；`sessions.revoked=true`。
  - 未登出时刷新成功，旧 access token 仍可用至过期。
  - `curl '/api/...?token=xxx'`（函数路径）返回 401 且 `audit_logs` 出现安全事件。

#### T-P0-13 编写管理员初始化与重置脚本

- **所属阶段**：P0 ｜ **优先级**：高 ｜ **工作量**：M ｜ **前置**：T-P0-02、U-08
- **涉及文件**：
  - `scripts/create-admin.mjs`（新建）
  - `scripts/reset-admin-password.mjs`（新建）
  - `scripts/README.md`（新建，操作说明）
- **实现要点**：
  1. 从环境变量读取 `SUPABASE_URL`、`SUPABASE_SERVICE_ROLE_KEY`、`ADMIN_SID`、`ADMIN_NAME`、`ADMIN_PHONE`；缺任一则退出并提示。
  2. 创建 Auth 用户（合成邮箱、随机强密码、`email_confirm=true`），写 `app_metadata.role='admin'`，插入 `profiles`（`role=admin, verified=true, credit=100`）与 `wallets`。
  3. 输出一次性密码到终端，**不写文件、不写日志、不写 seed.sql**；脚本可重复执行（已存在则更新角色并提示）。
  4. 重置脚本仅重置密码与角色，不删除管理员内容；每次执行写 `audit_logs`（`action='admin_bootstrap'`）。
- **验收标准**：
  - 执行后 `select sid,role,verified,credit from profiles where role='admin';` 返回 1 行，`verified=true,credit=100`。
  - 用该账号调 `auth-login` → 200；普通用户调 `/auth-login` 后访问管理接口 → 403。
  - `grep -ri "admin123\|service_role" scripts/ js/ config.js` 无命中（除环境变量名）。

#### T-P0-14 新增前端环境配置 `config.js`

- **所属阶段**：P0 ｜ **优先级**：高 ｜ **工作量**：S ｜ **前置**：T-P0-01（可与后端并行）
- **涉及文件**：`js/config.js`（新建）
- **实现要点**：
  1. 根据 `location.hostname` 选择环境：`localhost/127.0.0.1` → dev；`*.github.io` → prod；其他 → 读 `window.__CAMPUSHUB_OVERRIDE__`（可选）。
  2. 输出 `window.CAMPUSHUB_CONFIG = {env, apiBase, supabaseUrl, supabaseAnonKey, functionsBase, features:{write,ai,upload,invite}, pollInterval:30000, cacheTTL:{list:60,detail:120,dict:86400}, allowedOrigins?}`。
  3. `apiBase` 为空时前端进入只读降级；仅含公开信息（anon key 可公开），**不得**出现 service_role / AI Key。
  4. 增加 `version` 字段，供资源查询串与缓存失效使用。
- **验收标准**：
  - 打开 `index.html`，控制台输出 `CAMPUSHUB_CONFIG.env` 为 `dev`。
  - 修改 `apiBase` 为另一地址后，所有请求（Network 面板）指向新地址，业务 JS 未改动。
  - `grep -ri "service_role\|sk-" js/config.js js/` 无命中。

#### T-P0-15 新增 HTTP 客户端 `api.js` 与会话快照 `session.js`

- **所属阶段**：P0 ｜ **优先级**：高 ｜ **工作量**：L ｜ **前置**：T-P0-14、T-P0-08
- **涉及文件**：
  - `js/api.js`（新建）
  - `js/session.js`（新建）
- **实现要点**：
  1. `API.request({method,path,query,body,auth,idempotencyKey})` 为唯一出网口；拼接 `apiBase`，注入 `Authorization: Bearer`，超时 15s，GET 缓存（TTL 按 config），写后失效关联键。
  2. 401 单飞刷新：同一时刻仅一个刷新请求，其余排队；刷新成功重放原请求一次；失败清 `Sess` 并抛 `UNAUTHORIZED`。
  3. 重试：超时/5xx 重试 2 次（300ms/900ms），403/409/429 不重试；连续 3 次失败置 `mode='degraded'`。
  4. DTO 映射：`snake_case → camelCase`、ISO 时间 → 毫秒、`liked_by_me/collected_by_me → likedByMe/collectedByMe`、`description → desc`、`class_name → class`、`is_read → read`；同时生成 `likes/collects` 兼容数组（仅当前用户 ID）。
  5. `session.js`：`Sess.user/accessToken/refreshToken/expiresAt/unreadCount/mode`，持久化 `campushub_session_v2`；`storage` 事件多标签同步；`?token=` 直接拒绝。
- **验收标准**：
  - 手动把 `expiresAt` 改成过去时间，发起任意请求 → 自动刷新一次并成功返回，Network 中刷新请求只有 1 个。
  - 断网后连续请求 → 3 次尝试后返回错误，`Sess.mode='degraded'`，页面可读缓存。
  - 页面对象字段为 `createdAt`（毫秒数字）而服务端返回 ISO 字符串，说明 DTO 映射生效。

#### T-P0-16 重写 `store.js` 为内存缓存与只读快照

- **所属阶段**：P0 ｜ **优先级**：高 ｜ **工作量**：M ｜ **前置**：T-P0-15
- **涉及文件**：`js/store.js`（重写）
- **实现要点**：
  1. 保留 `all/find/findIdx/where` 签名，数据源改为 `tables` 内存表；`hydrate(tables)` 合并 API 响应；`upsert/removeLocal` 仅供 `service.js` 回填。
  2. `snapshot()/restore()` 读写 `campushub_cache_v2`（按用户隔离、单条 ≤200KB、总量 ≤4MB）；`reset()` 仅清缓存，不生成种子数据。
  3. `campushub_db_v1` 只读加载，供迁移使用，运行时不再写回；`setSession/getSession/clearSession` 委托给 `Sess`，旧键只用于迁移提示。
  4. 表名别名：`goodsWants → wants`、`users → profiles`、`auditLogs → audit_logs`，页面旧代码零改动。
  5. 移除 `seed()` 与本地 `audit()`。
- **验收标准**：
  - 页面 `Store.all('posts')` 返回服务端水合后的数据；`Store.find('goodsWants',id)` 仍能按旧名找到 `wants` 记录。
  - 执行 `Store.reset()` 后 `campushub_db_v1` 仍存在且内容未被修改。
  - `localStorage['campushub_cache_v2']` 在断网刷新后可恢复列表。

#### T-P0-17 改造 `service.js` 认证与用户门面为 Promise

- **所属阶段**：P0 ｜ **优先级**：高 ｜ **工作量**：M ｜ **前置**：T-P0-15
- **涉及文件**：`js/service.js`（重写/改造）
- **实现要点**：
  1. `S.Auth.register/login/logout` 改 `async`，调用 `API`，成功写 `Sess`，返回 `{ok,msg,user}`；失败返回 `{ok:false,code,msg}`。
  2. `S.Auth.current()` **保持同步**返回 `Sess.user`；`S.User.get(id)` 保持同步读缓存；新增 `S.User.load(id)` 异步拉取。
  3. `S.User.update/verify/follow` 改 `async`；`follow` 幂等；`S.User.me()` 异步拉完整资料。
  4. 其他方法组先保留旧签名占位（抛 `NOT_IMPLEMENTED`），由 P1~P4 逐步替换，确保页面不会因缺方法报错。
- **验收标准**：
  - 登录页调用 `await S.Auth.login(sid,pwd)` 成功返回 `{ok:true,user}`；错误密码返回 `{ok:false,code:'INVALID_CREDENTIALS'}`。
  - 刷新页面后 `S.Auth.current()` 同步返回用户，无需重新登录。
  - 未实现的 `S.Post.list` 调用抛出明确 `NOT_IMPLEMENTED`，不导致全站白屏。

#### T-P0-18 让 `router.js` 支持异步渲染与全局守卫

- **所属阶段**：P0 ｜ **优先级**：高 ｜ **工作量**：M ｜ **前置**：T-P0-17
- **涉及文件**：`js/router.js`（修改）
- **实现要点**：
  1. `render` 检测 handler 返回 Promise：先渲染 `Components.loadingState()`，`await` 后替换 `#app.innerHTML`；捕获异常展示现有空态，不白屏。
  2. 新增 `Router.before(fn)` 全局守卫，可返回 `false` 阻止渲染或返回新路径重定向；不影响现有 `on/go/back/current`。
  3. 渲染期间若 hash 已变化（快速切页），丢弃旧结果，避免竞态覆盖。
  4. 保持 hash 路由与 `file://` 双击可用。
- **验收标准**：
  - 任一页面 handler 返回 Promise 时，先出现「加载中…」再显示内容。
  - handler 抛错时显示「页面出错了，请刷新重试」，控制台有错误日志。
  - 连续快速点击两个路由，最终页面与 URL 一致，无旧页面回填。

#### T-P0-19 改造 `app.js` 启动流程、降级横幅与轮询骨架，并注入脚本

- **所属阶段**：P0 ｜ **优先级**：高 ｜ **工作量**：M ｜ **前置**：T-P0-18、T-P0-09
- **涉及文件**：
  - `js/app.js`（修改）
  - `index.html`（修改，插入 3 个脚本）
  - `admin.html`（修改，插入 3 个脚本 + 依赖）
  - `css/style.css`（修改，追加横幅/加载态样式约 10 行）
- **实现要点**：
  1. `bootstrap()`：配置检查 → `GET /api/health` → 会话恢复（快照 + `/api/users/me` 校验）→ 预取字典/钱包/未读数 → `Router.start()`；任一步失败不阻塞渲染。
  2. `requireLogin` 改读 `Sess.user`；未登录仍写 `sessionStorage.after_login`，回跳逻辑不变。
  3. `startUnreadPolling()`：页面可见时每 30s 调 `S.Notif.refreshUnread()`，`visibilitychange` 暂停/恢复；未登录不轮询。
  4. 降级横幅：`Sess.mode!=='online'` 时在 `#app` 顶部插入复用 `.card` 的提示「服务暂不可用，当前为只读模式」，不新增紫色按钮。
  5. HTML 脚本顺序：`utils.js → config.js → api.js → session.js → store.js → service.js → ai.js → router.js → components.js → 页面 → app.js`；`admin.html` 为 `utils/config/api/session/store/service/admin`。
- **验收标准**：
  - `apiBase` 置空后打开页面，顶部出现只读横幅，列表可用（缓存），写按钮后续阶段禁用。
  - 登录后刷新页面仍为登录态；关闭标签再打开仍恢复。
  - 页面可见时 Network 每 30s 出现一次 `unread-count` 请求；切到其他标签后停止。

#### T-P0-20 改造登录/注册页并完成 P0 端到端联调与安全冒烟

- **所属阶段**：P0 ｜ **优先级**：高 ｜ **工作量**：M ｜ **前置**：T-P0-19、T-P0-13
- **涉及文件**：
  - `js/pages/auth.js`（修改，约 10 行）
  - `js/utils.js`（只读确认，预计不改）
- **实现要点**：
  1. `doLogin/doRegister` 改 `async`，`await S.Auth.*`，失败按错误码提示（`INVALID_CREDENTIALS/ACCOUNT_BANNED/ACCOUNT_LOCKED/DUPLICATE`）。
  2. 移除「演示账号一键登录」与默认密码预填；保留学号/密码输入与回跳 `after_login`。
  3. 注册成功后直接进入目标页；未实名提示保留在「我的」。
  4. 联调清单：注册 → 登录 → 刷新 → 登出 → 游客浏览；健康检查；未登录写操作 401；密码不出现在响应/日志；`?token=` 401。
- **验收标准**：
  - 新用户注册后自动登录，刷新页面仍登录，登出后回登录页。
  - 连续 5 次错误密码后提示「账号已临时锁定，剩余 XX 分钟」。
  - 未登录访问 `#/forum/new` 跳登录，登录后回到发帖页。
  - 用浏览器 Network 检查登录响应与 `auth-register` 日志，无明文密码；`js/` 与 `config.js` 无 secret。

### 2.3 验证关卡（P0 退出条件）

全部满足才可进入 M1 / P1：

1. `GET /functions/v1/health` 返回 200 且 `db:'ok'`。
2. 新用户可注册、登录；刷新页面会话保持；登出后旧 refresh token 失效。
3. 游客可打开 `index.html`，论坛/委托/闲置列表不因未登录报错（数据可先为空）。
4. 未登录调用任意写接口返回 401；普通用户访问 `audit_logs` 返回 0 行；普通用户改自己 `role` 无效。
5. 同一学号重复注册、第 4 个同手机号注册均被拒绝；连续 5 次错误密码锁定 15 分钟。
6. 前端产物扫描：`js/`、`config.js` 无 `service_role`、`sk-`、`admin123`。
7. 375×667 视口无横向滚动；页面无默认全紫色按钮。

### 2.4 失败回退动作

| 失败点 | 回退动作 | 目标时间 |
|---|---|---|
| 迁移脚本报错 | 执行对应 `down` 脚本（仅删除本次新增对象），修复后重跑；不删除 `auth.users` | 30 分钟 |
| RLS 策略误配导致越权 | 立即 `revoke` 相关表权限并关闭 `features.write`；用默认拒绝策略覆盖；修复后跑 RLS 用例 | 30 分钟 |
| 认证链路异常 | 前端 `config.js` 置空 `apiBase` → 进入只读；回退 `js/api.js` 到上一提交 | 5 分钟 |
| 前端白屏 | `git revert` 上一提交并推送 `main`，Pages 重新发布；本地先用 `python -m http.server` 验证 | 5 分钟 |
| 管理员无法登录 | 用 `scripts/reset-admin-password.mjs` 重置；写审计 | 30 分钟 |

---
## 3. 阶段 P1：只读浏览链路

### 3.1 阶段目标与范围

让游客与登录用户都能浏览论坛、委托、闲置、搜索与他人主页；列表支持服务端筛选/排序/分页；断网可读缓存；页面视觉与交互保持不变。**不包含**任何写操作。

### 3.2 任务清单

#### T-P1-01 建立读模型视图与 `api.js` 读路由映射

- **所属阶段**：P1 ｜ **优先级**：高 ｜ **工作量**：L ｜ **前置**：T-P0-06、T-P0-15
- **涉及文件**：
  - `supabase/migrations/20261127001100_feed_views.sql`（新建）
  - `supabase/migrations/20261127001200_search_rpc.sql`（新建）
  - `js/api.js`（修改：读路由表）
- **实现要点**：
  1. 新建列表视图/函数：`commission_public`、`goods_public`（已建可复用）、`post_feed`（已建可复用），统一输出页面所需字段 + 作者摘要（`author_name/author_avatar`）+ 计数列。
  2. 在 `api.js` 增加 `readRoutes` 映射：`GET /api/posts|commissions|goods|users/:id` → PostgREST 视图查询；`GET /api/search` → RPC `search_all(kw,type,page,page_size)`；`GET /api/posts/:id/comments` → `comments` 视图（仅 `status='active'`）。
  3. 查询参数统一：`page`（默认 1）、`pageSize`（默认 20，上限 50）、`sort`（`new|hot|price`）、`tag|college|cat|status|quality|kw|minPrice|maxPrice`；返回 `{data,page:{page,pageSize,total,hasMore}}`。
  4. 服务端排序：`new=created_at desc`、`hot=like_count+comment_count desc`、`price=price asc`；标签用 GIN 索引，关键词用 `ilike`。
- **验收标准**：
  - `curl '<supabaseUrl>/rest/v1/post_feed?select=*&limit=20&offset=0' -H 'apikey: <anon>'` 返回 200 与 ≤20 条。
  - 请求 `pageSize=100` 时服务端按 50 截断或返回 `VALIDATION_ERROR`。
  - `GET /api/search?kw=快递&type=all` 返回 `post/commission/goods/user` 四组，每组带各自分页。

#### T-P1-02 实现 `service.js` 只读方法组

- **所属阶段**：P1 ｜ **优先级**：高 ｜ **工作量**：M ｜ **前置**：T-P1-01、T-P0-16
- **涉及文件**：`js/service.js`（修改）
- **实现要点**：
  1. `S.Post.list(filter)` / `S.Post.load(id)` / `S.Post.get(id)`：`list` 异步分页并写 `S.lastPage`；`get` 同步读缓存；`load` 异步拉详情并水合缓存。
  2. `S.Comm.list/load/get/bids/messages`、`S.Goods.list/load/get/wants`：列表异步、详情 `load` 异步、`get` 同步。
  3. `S.Search.all(kw,type,page)` 异步四类；`S.User.load(id)` 异步他人主页；`S.User.get(id)` 同步读缓存。
  4. 所有读方法失败时先返回缓存（若有），再抛出可识别错误；不写缓存为 `undefined`。
- **验收标准**：
  - `await S.Post.list({page:1})` 返回数组，`S.lastPage.total` ≥ 0。
  - `S.Post.get(id)` 在详情页二次渲染时同步返回对象，无闪烁。
  - 断开网络后 `S.Post.list()` 返回上次缓存并提示离线，而非抛错白屏。

#### T-P1-03 论坛列表与详情异步化

- **所属阶段**：P1 ｜ **优先级**：高 ｜ **工作量**：M ｜ **前置**：T-P1-02
- **涉及文件**：`js/pages/forum.js`（修改）
- **实现要点**：
  1. `list/detail` 改 `async`；`S.Post.list`、`S.Post.load`、`S.Comment.list` 加 `await`；保留现有 DOM 结构与类名。
  2. 通知专区取 `isNotice=true` 的前 2 条（服务端 `?isNotice=1&limit=2` 或列表内筛选）；学院/标签筛选仍在服务端完成。
  3. 详情改用 `p.likedByMe/p.collectedByMe` 与 `p.likeCount/p.collectCount`，移除 `likes.includes(uid)` 与数组长度计数。
  4. 分页：首屏 20 条，底部「加载更多」调 `S.Post.list({page:n+1})` 追加；筛选切换重置页码。
- **验收标准**：
  - 游客打开 `#/forum` 能看到 ≥1 条帖子；切换标签/学院/排序后列表变化且 URL 不变逻辑保持。
  - 滚动到底点击「加载更多」，条数增加且不重复。
  - 详情页点赞数/收藏数与列表一致；匿名帖不显示作者身份。

#### T-P1-04 委托列表与详情异步化

- **所属阶段**：P1 ｜ **优先级**：高 ｜ **工作量**：M ｜ **前置**：T-P1-02
- **涉及文件**：`js/pages/commission.js`（修改）
- **实现要点**：
  1. `list/detail` 改 `async`；列表用 `S.Comm.list({cat,status,sort,page})`；详情用 `S.Comm.load(id)` 一次取回委托 + 按角色裁剪的 `bids` + `messages` + `reviews`。
  2. 详情页的申请列表不再 `S.Comm.bids(id).filter(...)` 全量过滤，改为使用服务端已裁剪结果（发布人全部、接单人仅本人）。
  3. 状态标签、时间线、金额格式沿用现有 `U.statusTag/U.money/U.fmtTime`，不改样式。
  4. 列表分页与「加载更多」同论坛；筛选条保持胶囊样式。
- **验收标准**：
  - 游客可打开 `#/commission` 与 `#/commission/:id`，无 `undefined`/空白字段。
  - 接单人查看详情只看到自己的申请；发布人看到全部申请。
  - 切换分类/状态/排序后结果符合筛选，URL 路径同步。

#### T-P1-05 闲置列表与详情异步化

- **所属阶段**：P1 ｜ **优先级**：高 ｜ **工作量**：M ｜ **前置**：T-P1-02
- **涉及文件**：`js/pages/goods.js`（修改）
- **实现要点**：
  1. `list/detail` 改 `async`；列表用 `S.Goods.list({cat,quality,sort,page})`，详情 `S.Goods.load(id)`。
  2. 详情 `contact` 仅交易双方可见（服务端已裁剪），前端不额外判断；「想要」列表由服务端按角色返回。
  3. 商品网格 `Components.paged` 改为服务端分页（首屏 6 条，加载更多）。
  4. 保留分类/成色胶囊筛选、价格与排序交互。
- **验收标准**：
  - 游客打开 `#/goods` 能浏览在售物品；已售出/已下架按服务端可见性展示。
  - 非交易双方看不到联系方式；卖家/买家可见。
  - 切换成色与排序后结果正确，「加载更多」无重复。

#### T-P1-06 搜索页与他人主页异步化

- **所属阶段**：P1 ｜ **优先级**：中 ｜ **工作量**：M ｜ **前置**：T-P1-02
- **涉及文件**：`js/pages/mine.js`（修改 `user/search`）
- **实现要点**：
  1. `user(ctx)` 改 `async`：`await S.User.load(id)` + 非匿名帖子分页 + 在售闲置；匿名帖不出现。
  2. `search(ctx)` 改 `async`：`await S.Search.all(kw,type,page)`；四类分组渲染，关键词高亮沿用现有实现。
  3. 用户搜索结果排除管理员、学号/手机号脱敏；空关键词显示「请输入关键词」。
  4. 分页：每类最多 20 条，底部「加载更多」按类型追加。
- **验收标准**：
  - 搜索「快递」返回四类结果；切换类型只剩该类。
  - 搜索 `admin` 不返回管理员账号；结果中学号为掩码形式。
  - 他人主页「发布的帖子」不含匿名帖；手机号显示 `138****1111`。

#### T-P1-07 完善只读缓存、加载态与卡片计数字段

- **所属阶段**：P1 ｜ **优先级**：中 ｜ **工作量**：M ｜ **前置**：T-P1-03、T-P1-04、T-P1-05
- **涉及文件**：
  - `js/components.js`（修改）
  - `js/store.js`（修改）
  - `css/style.css`（修改，复用现有类，约 5 行）
- **实现要点**：
  1. `postItem/commItem/goodsItem` 改用 `likeCount/collectCount/commentCount` 与内嵌作者摘要；`S.User.get` 缺失时回退 `author_name`，不再显示「未知用户」。
  2. `Components.paged/loadMore` 支持服务端分页回调（传入 `onLoadMore`），保留旧签名兼容。
  3. 列表请求失败时展示缓存 + `Components.empty` 的「网络异常，展示缓存内容」；加载态使用 `loadingState()`。
  4. 卡片视觉保持白底 16px 圆角、胶囊标签；不新增按钮样式。
- **验收标准**：
  - 列表卡片点赞/收藏数与详情一致；匿名帖显示「匿名用户」。
  - 断网后列表显示缓存与离线提示，不出现空白页。
  - 375×667 下卡片无横向滚动，底部 TabBar 可用。

#### T-P1-08 P1 只读链路验证与视觉回归

- **所属阶段**：P1 ｜ **优先级**：高 ｜ **工作量**：M ｜ **前置**：T-P1-07
- **涉及文件**：无新增（验证任务，可新增 `docs/test/p1-checklist.md` 记录结果）
- **实现要点**：
  1. 逐页验证：论坛、委托、闲置、搜索、他人主页、通知入口（未登录）。
  2. 验证筛选/排序/分页/缓存/降级；记录每页首屏时间（Chrome 4G 模拟）。
  3. 375px 视觉核对：背景 `#f7f6f9`、白卡、胶囊标签、主色 `#7b61ff`。
- **验收标准**：
  - 5 个页面在游客态全部可用，无控制台报错。
  - 列表首屏 P95 ≤ 800ms（演示负载），首屏可交互 ≤ 2.5s。
  - 断网刷新后列表显示缓存与横幅，写入口不出现（或禁用）。

### 3.3 验证关卡（P1 退出条件，即 M1）

1. 公网 `https://<user>.github.io/<repo>/` 可打开，注册/登录/刷新/登出可用。
2. 游客可浏览论坛、委托、闲置、搜索、他人主页；四页无 404、无空白。
3. 列表分页 ≤20/页、`pageSize` 上限 50；筛选/排序参数生效。
4. 断网后页面显示缓存与只读横幅；控制台无未捕获异常。
5. 375px 无横向滚动，胶囊标签与白卡样式不变。
6. `/api/health` 与首屏性能达标（P95 列表 ≤800ms、首屏 ≤2.5s）。

### 3.4 失败回退动作

| 失败点 | 回退动作 | 目标时间 |
|---|---|---|
| 某页异步渲染白屏 | 该页保留旧同步分支（`features.readLegacy=true`），其余页继续；修复后关闭开关 | 30 分钟 |
| PostgREST 读性能差 | 为列表加覆盖索引；仍不达标则改为 Edge 读函数 + 60s 缓存 | 1 天 |
| 分页重复/丢失 | 改用 `created_at,id` 游标分页；前端去重 | 4 小时 |
| 缓存导致脏数据 | 提升 `cacheTTL` 版本号并清 `campushub_cache_v2`；写后失效 | 1 小时 |

---

## 4. 阶段 P2：论坛写入与通知

### 4.1 阶段目标与范围

打通「实名用户发帖 → 点赞/收藏/评论/回复/举报 → 通知生成 → 30s 内红点出现」的论坛闭环，并在公开接口彻底裁剪匿名作者。所有写操作经 Edge Function/RPC，前端仅加 `await`。

### 4.2 任务清单

#### T-P2-01 实现发帖与删帖（含字段校验、实名、级联软删）

- **所属阶段**：P2 ｜ **优先级**：高 ｜ **工作量**：L ｜ **前置**：T-P0-05、T-P0-08
- **涉及文件**：
  - `supabase/functions/posts-create/index.ts`（新建）
  - `supabase/migrations/20261127001300_post_functions.sql`（新建，`create_post()`、`delete_post()`）
- **实现要点**：
  1. `posts-create`：校验 `title 1~100`、`content 1~5000`、`tags ≤5` 且以 `#` 开头、`images ≤9`、`college` 合法；`is_verified()` 为假返回 403 `NOT_VERIFIED`；禁言返回 403 `ACCOUNT_BANNED`。
  2. 写入 `posts`（`author_id=auth.uid()`、`anonymous`、`is_notice`、`status='active'`、`legacy_id` 可空），返回新帖（匿名帖对本人返回 `authorId`，公开视图裁剪）。
  3. `delete_post()`：作者或管理员可删；将 `status='deleted'`，级联软删评论；不物理删除；写审计。
  4. 图片字段只接受 URL（P8 前允许空数组），拒绝 Base64 >100KB 的请求体。
- **验收标准**：
  - 实名用户发帖 → 201，列表出现该帖；未实名 → 403 `NOT_VERIFIED`；空标题 → 400。
  - 作者删帖后详情 404/`NOT_FOUND`，列表不再出现；评论接口返回 404。
  - 用户 A 删除用户 B 的帖子 → 403。

#### T-P2-02 实现点赞、收藏、评论、评论点赞（幂等 + 计数一致）

- **所属阶段**：P2 ｜ **优先级**：高 ｜ **工作量**：L ｜ **前置**：T-P2-01
- **涉及文件**：
  - `supabase/migrations/20261127001400_interaction_functions.sql`（新建）
  - `supabase/functions/posts-interact/index.ts`（新建，统一处理 like/collect/report 路由）
- **实现要点**：
  1. `toggle_like(target_type,target_id)`：`post|comment`；`insert ... on conflict do nothing`；取消则删除；返回 `{liked,likeCount}`。
  2. `toggle_collect(target_type,target_id)`：`post|commission|goods`；返回 `{collected,collectCount}`。
  3. `create_comment(post_id,content,parent_id)`：实名校验；`parent_id` 必须属于同一帖子；内容 1~500。
  4. `toggle_comment_like` 复用 `toggle_like`；所有函数内校验对象存在且 `status='active'`。
- **验收标准**：
  - 连续点赞两次 → 最终未点赞，`like_count` 回到原值；并发双击只记录 1 次。
  - 收藏 3 类对象后「我的收藏」可见（P5 验证）；取消后消失。
  - 回复某评论后 `parent_id` 正确、帖子 `comment_count` +1。

#### T-P2-03 实现举报创建（帖子/评论/委托/闲置）

- **所属阶段**：P2 ｜ **优先级**：中 ｜ **工作量**：S ｜ **前置**：T-P2-02
- **涉及文件**：
  - `supabase/migrations/20261127001500_report_functions.sql`（新建，`create_report()`）
  - `supabase/functions/reports-create/index.ts`（新建）
- **实现要点**：
  1. 校验 `targetType in (post,comment,commission,goods)`、目标存在、`reason 1~200`；登录用户可提交。
  2. 写 `reports(status='待处理')`；对应对象 `report_count+1`（帖子/委托/商品）。
  3. 同一用户对同一对象重复举报：返回 `DUPLICATE` 或幂等成功（不重复累加）。
- **验收标准**：
  - 举报帖子后 `select status from reports where ...` 为「待处理」，`posts.report_count` +1。
  - 不存在对象举报 → 404；理由为空 → 400。
  - 同一用户重复举报不产生第二条待处理记录。

#### T-P2-04 实现通知生成、outbox 与 5 分钟合并

- **所属阶段**：P2 ｜ **优先级**：高 ｜ **工作量**：L ｜ **前置**：T-P2-02
- **涉及文件**：
  - `supabase/migrations/20261127001600_notification_functions.sql`（新建，`notify_user()`、`flush_notification_outbox()`）
  - `supabase/functions/_shared/notify.ts`（新建）
- **实现要点**：
  1. `notify_user(user_id,type,content,ref_type,ref_id,actor_id)`：`actor_id=user_id` 时不生成；生成 `dedupe_key = user+type+ref+5分钟桶`，冲突时更新汇总文案（「等 N 人赞了你的帖子」）。
  2. 通知类型覆盖：点赞/评论/回复/关注/接单申请/接单/订单状态/闲置预订/闲置售出/系统。
  3. 通知写入失败不影响主事务：写 `notification_outbox(status='pending',retry_count)`，定时任务每 5 分钟重试。
  4. `expires_at = now()+90 days`，供清理任务使用。
- **验收标准**：
  - A 点赞 B 的帖子 → B 收到 1 条「点赞」通知；A 点赞自己的帖子 → 不生成。
  - 5 分钟内 3 人点赞同一帖 → B 只有 1 条合并通知，内容含人数。
  - 手动让通知插入失败（触发器抛错）→ 主操作仍成功，`notification_outbox` 有记录。

#### T-P2-05 实现通知读取接口（列表、未读数、单条已读、全部已读）

- **所属阶段**：P2 ｜ **优先级**：高 ｜ **工作量**：M ｜ **前置**：T-P2-04
- **涉及文件**：
  - `supabase/functions/notifications/index.ts`（新建）
  - `js/api.js`（修改：读路由映射 `GET /api/notifications*`）
- **实现要点**：
  1. `GET /api/notifications?page&pageSize&unreadOnly` → 本人列表 + `unreadCount`；`GET /api/notifications/unread-count` 只查计数。
  2. `PATCH /api/notifications/:id/read`：校验归属，越权 403；返回 `{read:true,unreadCount}`。
  3. `PATCH /api/notifications/read-all`：本人全部置已读。
  4. 通知返回 `refType/refId`；关联对象已删除时 `refExists=false`，供前端提示「内容已删除」。
- **验收标准**：
  - B 有 3 条未读 → `unread-count` 返回 3；点击一条后返回 2。
  - A 读取 B 的通知 ID → 403。
  - 全部已读后 `unreadCount=0`，列表全部 `read=true`。

#### T-P2-06 接线 `service.js` 论坛写方法与乐观更新

- **所属阶段**：P2 ｜ **优先级**：高 ｜ **工作量**：M ｜ **前置**：T-P2-05
- **涉及文件**：`js/service.js`（修改）
- **实现要点**：
  1. `S.Post.create/remove`、`S.Post.like/collect`、`S.Comment.create/like`、`S.Report.create` 改 `async`；返回结构兼容 `{ok,msg,post|comment|liked|collected}`。
  2. 点赞/收藏做乐观更新：先改缓存计数与布尔，失败回滚并 `U.toastError`；发帖/评论/举报不做乐观更新。
  3. 写成功后失效相关缓存键（帖子列表/详情、通知未读）。
  4. `S.Notif.list/refreshUnread/read/readAll` 异步；`S.Notif.unreadCount()` 同步读 `Sess`。
- **验收标准**：
  - 双击点赞时按钮即时变化，失败后回滚并提示。
  - 发帖成功后列表与「我的讨论」出现新帖（P5 验证）。
  - 通知未读数在写成功后立即刷新，不等 30s。

#### T-P2-07 接线论坛页面与通知铃铛，完成 P2 验收

- **所属阶段**：P2 ｜ **优先级**：高 ｜ **工作量**：L ｜ **前置**：T-P2-06
- **涉及文件**：
  - `js/pages/forum.js`（修改：写操作 `await`、`_report` 改 `S.Report.create`）
  - `js/components.js`（修改：`bell/renderNotif/openNotif/_readAllNotif`）
  - `js/pages/auth.js`（只读确认，无改动）
- **实现要点**：
  1. 发帖 `_submit`、评论 `_cmt/_reply`、点赞 `_like/_likeCmt`、收藏 `_collect`、举报 `_report` 全部改 `async` 并 `await`；成功后刷新当前页。
  2. 通知铃铛读 `Sess.unreadCount`；下拉列表异步加载；点击先 `read` 再按 `refType` 跳转，`refExists=false` 时提示「内容已删除」并留在通知页。
  3. 匿名帖前端不再尝试 `S.User.get(authorId)`，直接用 `author_name`。
  4. 保留所有现有 DOM、类名与胶囊筛选条。
- **验收标准**：
  - 实名用户完成「发帖 → 点赞 → 评论 → 回复 → 收藏 → 举报」全流程，计数一致。
  - 匿名帖在列表/详情/搜索/通知均不显示真实作者；后台可追溯（P6 验证）。
  - 他人点赞后 30s 内红点出现；点击通知跳转到正确详情。

### 4.3 验证关卡（P2 退出条件，即 M2）

1. 实名用户论坛全流程可用；未实名发帖/评论返回 403。
2. 点赞/收藏/评论幂等，计数与明细一致（并发双击无漂移）。
3. 匿名帖在公开列表、详情、搜索、通知中均无 `authorId`/真实姓名。
4. 通知：点赞/评论/回复/关注生成；不给自己发；5 分钟合并；未读数 30s 内更新；越权读取 403。
5. 删帖后评论级联不可见，通知点击提示「内容已删除」。
6. UI 与 P1 一致，无新增紫色按钮。

### 4.4 失败回退动作

| 失败点 | 回退动作 | 目标时间 |
|---|---|---|
| 写接口 500 集中出现 | 关闭 `features.write` → 前端只读；定位 requestId 日志 | 10 分钟 |
| 计数不一致 | 执行对账 SQL 重算 `like_count/collect_count/comment_count`；修复触发器 | 1 小时 |
| 匿名泄露 | 立即下线相关视图/接口（返回 403），修复 `post_feed` 后重发；写审计排查 | 30 分钟 |
| 通知风暴 | 关闭通知生成开关（仅写 outbox），提高合并窗口到 30 分钟 | 30 分钟 |
| 前端写操作报错 | 回退 `forum.js/components.js` 到上一提交；保留只读 | 5 分钟 |

---
## 5. 阶段 P3：委托资金链路

### 5.1 阶段目标与范围

打通「发布委托 → 他人申请 → 发布人选定（原子冻结）→ 状态推进 → 完成结算/取消退款 → 双方评价」全流程；验证数据库行锁、事务、幂等与钱包一致性（REQ-NFR-08/09、REQ-COMM-01~15、REQ-WALLET-01~05）。

### 5.2 任务清单

#### T-P3-01 实现委托发布接口（订单号、校验、时间线）

- **所属阶段**：P3 ｜ **优先级**：高 ｜ **工作量**：M ｜ **前置**：T-P2-07
- **涉及文件**：
  - `supabase/functions/commissions-create/index.ts`（新建）
  - `supabase/migrations/20261127001700_commission_create.sql`（新建，`create_commission()`）
- **实现要点**：
  1. 校验标题 1~50、描述 1~1000、分类属 6 类、价格 >0 且两位小数、截止时间晚于 `now()`、地点 1~100；实名校验。
  2. 订单号 `CM` + 时间戳/序列（`CM20261127xxxxx`），全局唯一；初始 `status='待接单'`、`timeline=[{status:'待接单',ts:now}]`、`frozen=false,frozen_amount=0`。
  3. 写 `commissions` 与审计；返回新委托（含 `orderNo`）。
- **验收标准**：
  - 合法发布 → 201，详情时间线首条为「待接单」，`orderNo` 唯一。
  - 截止时间早于当前 → 400「截止时间需晚于当前时间」；价格 0 → 400。
  - 未实名发布 → 403 `NOT_VERIFIED`。

#### T-P3-02 实现接单申请接口（非本人、未重复、实名）

- **所属阶段**：P3 ｜ **优先级**：高 ｜ **工作量**：M ｜ **前置**：T-P3-01
- **涉及文件**：
  - `supabase/migrations/20261127001800_bid_functions.sql`（新建，`create_bid()`）
  - `supabase/functions/bids-create/index.ts`（新建）
- **实现要点**：
  1. 校验：非发布人；委托 `status='待接单'` 且未过期；该用户未提交过申请；实名且未禁言。
  2. `quote` 默认委托标价，>0；`note ≤200`；写 `bids(status='待选')`。
  3. 通知发布人「收到接单申请」；`commission_id+user_id` 唯一约束兜底并发重复提交。
- **验收标准**：
  - 他人申请成功 → 发布人收到通知，详情申请列表出现。
  - 发布人申请自己的委托 → 403 `CANNOT_BID_SELF`；重复申请 → 409 `DUPLICATE`。
  - 已过期委托申请 → 409 `INVALID_STATE`。

#### T-P3-03 实现选定接单人事务（冻结 + 幂等）

- **所属阶段**：P3 ｜ **优先级**：高 ｜ **工作量**：L ｜ **前置**：T-P3-02、T-P0-07
- **涉及文件**：
  - `supabase/migrations/20261127001900_accept_bid.sql`（新建，`accept_bid()`）
  - `supabase/functions/commissions-accept/index.ts`（新建）
- **实现要点**：
  1. 固定锁顺序：`commissions → bids → wallets`；`select ... for update`。
  2. 校验调用者为发布人、委托「待接单」且未过期、`bid` 属于该委托且「待选」、发布人可用余额 ≥ 报价（D-07 余额不足禁止选定）。
  3. 事务内：钱包可用减、冻结加；该 `bid` 置「选中」，同委托其他「待选」置「未选中」；委托置「已接单」、写 `accepted_by/frozen/frozen_amount/timeline`；写审计。
  4. 幂等：同一 `Idempotency-Key` 或同 `bidId` 重复调用且已选定同一人 → 返回首次结果，不重复冻结；并发选定两个不同申请只有一个成功。
  5. 通知接单人「你被选定」（失败写 outbox，不回滚主事务）。
- **验收标准**：
  - 选定成功 → 钱包 `balance` 减、`frozen` 加，委托「已接单」，其余申请「未选中」。
  - 余额不足 → 409 `INSUFFICIENT_BALANCE`，钱包与状态均不变。
  - 并发两个申请同时被选定 → 1 个 200、1 个 409；只有 1 条「选中」。
  - 重复调用同一 `bidId` → 钱包只冻结一次。

#### T-P3-04 实现状态流转、取消退款与非法流转拦截

- **所属阶段**：P3 ｜ **优先级**：高 ｜ **工作量**：L ｜ **前置**：T-P3-03
- **涉及文件**：
  - `supabase/migrations/20261127002000_commission_status.sql`（新建，`change_commission_status()`）
  - `supabase/functions/commissions-status/index.ts`（新建）
- **实现要点**：
  1. 合法矩阵：发布人 `待接单→已取消`、`已接单→进行中`、`已接单→已取消`、`进行中→待验收`；发布人或接单人 `待验收→已完成`；系统 `待接单→已过期`；其他一律 `INVALID_STATE_TRANSITION`。
  2. 取消时（待接单/已接单）：若已冻结则解冻退款，写「委托退款」流水（`orderNo` 幂等），钱包恢复可用余额；通知双方。
  3. 状态变更追加 `timeline`；已完成/已取消/已过期不可再流转。
  4. 写审计（操作人、订单号、前后状态）。
- **验收标准**：
  - 取消「已接单」委托 → 冻结额归 0、可用余额恢复、生成退款流水。
  - `已完成 → 进行中` → 409 `INVALID_STATE_TRANSITION`。
  - 接单人尝试取消 → 403；第三方操作 → 403。
  - 同一状态重复提交 → 幂等返回当前状态，不重复退款。

#### T-P3-05 实现完成结算（解冻 + 打款 + 双流水 + 幂等）

- **所属阶段**：P3 ｜ **优先级**：高 ｜ **工作量**：L ｜ **前置**：T-P3-04
- **涉及文件**：
  - `supabase/migrations/20261127002100_settle_commission.sql`（新建，`settle_commission()`）
  - `supabase/functions/commissions-settle/index.ts`（新建，也可由 `commissions-status` 路由到 RPC）
- **实现要点**：
  1. 锁委托 → 校验 `status='待验收'`、调用者为发布人或接单人、`accepted_by` 非空。
  2. 按用户 ID 顺序锁发布人与接单人钱包；解冻发布人 `frozen`，扣减冻结额，接单人 `balance` 增加；`frozen_amount` 清 0、`frozen=false`。
  3. 写两条流水（发布人支出、接单人收入，`type='委托结算'`，`order_no` 为委托订单号），唯一约束防重复；委托置「已完成」并追加时间线。
  4. 幂等：已完成时直接返回首次结果与流水，不重复打款；通知接单人「订单已完成」。
- **验收标准**：
  - 完成一单 → 发布人冻结归 0、接单人余额增加报价金额、两条流水、委托「已完成」。
  - 重复调用完成接口 10 次 → 接单人余额只增加一次，流水仍为 2 条。
  - 非双方调用 → 403；「进行中」直接完成 → 409。

#### T-P3-06 实现评价与信用分调整

- **所属阶段**：P3 ｜ **优先级**：中 ｜ **工作量**：M ｜ **前置**：T-P3-05
- **涉及文件**：
  - `supabase/migrations/20261127002200_review_functions.sql`（新建，`create_review()`）
  - `supabase/functions/reviews-create/index.ts`（新建）
- **实现要点**：
  1. 仅「已完成」委托的发布人与接单人可评价；`score 1~5`；每人每单一次（`commission_id+from_user` 唯一）。
  2. 被评价人信用分：4~5 星 `+1`、1~2 星 `-2`、3 星不变；结果 `clamp(0,100)`；同一评价不重复调整。
  3. 写评价与审计；返回 `{review,credit}`；通知被评价人。
- **验收标准**：
  - 信用 100 收到 5 星 → 仍为 100；信用 1 收到 1 星 → 0（不为负）。
  - 同一方第二次评价 → 409 `ALREADY_REVIEWED`。
  - 未完成订单评价 → 409 `INVALID_STATE`；第三方评价 → 403。

#### T-P3-07 实现订单留言与钱包读接口

- **所属阶段**：P3 ｜ **优先级**：中 ｜ **工作量**：M ｜ **前置**：T-P3-03
- **涉及文件**：
  - `supabase/migrations/20261127002300_message_functions.sql`（新建，`send_commission_message()`）
  - `supabase/functions/commission-messages/index.ts`（新建）
  - `supabase/functions/wallet/index.ts`（新建，`/wallet/me`、`/wallet/me/transactions`）
- **实现要点**：
  1. 留言：仅委托发布人与接单人可读写；内容 1~1000；第三方 403；写后通知对方。
  2. 钱包：`GET /api/wallet/me` 返回 `{balance,frozen,available}`；`GET /api/wallet/me/transactions?page&type` 分页倒序，仅本人可见。
  3. 流水查询禁止跨用户；管理员在 P6 走管理端接口查看全部。
- **验收标准**：
  - 第三方请求留言列表/发送 → 403；双方可发送并收到通知。
  - 钱包金额与 `transactions` 汇总一致；`available = balance`，`frozen` 单独展示。
  - 用户 A 请求 B 的流水 → 403（或只返回 A 自己的）。

#### T-P3-08 实现委托过期定时任务与惰性判定

- **所属阶段**：P3 ｜ **优先级**：中 ｜ **工作量**：M ｜ **前置**：T-P3-04、U-07
- **涉及文件**：
  - `supabase/migrations/20261127002400_cron_expire.sql`（新建，`expire_commissions()` + `cron.schedule`）
  - `supabase/functions/commissions-expire/index.ts`（新建，备用 HTTP 触发）
- **实现要点**：
  1. `expire_commissions()`：`status='待接单' and deadline<now()` → 「已过期」，追加时间线，通知发布人；幂等可重跑。
  2. `pg_cron` 每分钟执行；若 U-07 未启用，则由读取接口在返回前调用同一函数（惰性判定）并记录告警。
  3. 详情/列表读取时若发现「待接单」且已过期，先修正再返回。
- **验收标准**：
  - 手动把某委托 `deadline` 改为过去时间，调用函数后状态为「已过期」并收到通知。
  - 过期委托提交申请 → 409；列表显示「已过期」。
  - 连续执行 `expire_commissions()` 两次，无重复通知。

#### T-P3-09 接线委托与钱包前端，并完成 P3 并发资金验收

- **所属阶段**：P3 ｜ **优先级**：高 ｜ **工作量**：L ｜ **前置**：T-P3-08
- **涉及文件**：
  - `js/service.js`（修改：委托/钱包方法组）
  - `js/pages/commission.js`（修改：所有写操作 `await`、删本地举报直插）
  - `js/pages/mine.js`（修改：钱包页 `await S.Wallet.load/txs`）
  - `scripts/test-concurrency.mjs`（新建：并发选定/结算测试脚本）
- **实现要点**：
  1. `S.Comm.create/bid/acceptBid/changeStatus/collect/sendMsg/review` 全部 `async`，`acceptBid` 带 `Idempotency-Key`；返回 `{ok,msg,wallet,commission}`。
  2. `S.Wallet.load()/txs()` 异步；钱包页展示余额、冻结额、分页流水；`S.Wallet.get()` 同步读缓存。
  3. `commission.js`：`_submit/_bid/_accept/_st/_cancel/_sendMsg/_collect/_report/_review` 改 `async`；`_report` 改用 `S.Report.create`；详情使用服务端已裁剪的 `bids/messages/reviews`，收藏用 `c.collectedByMe`。
  4. 并发脚本：用两个测试账号同时调 `accept` / 重复调 `settle`，校验仅一次成功、余额与流水一致。
- **验收标准**：
  - 浏览器完成一单全流程：发布 → 申请 → 选定 → 进行中 → 待验收 → 完成 → 双方评价；钱包同步变化。
  - 余额不足时选定按钮提示「余额不足」，委托仍为「待接单」。
  - 运行 `node scripts/test-concurrency.mjs`：并发选定 2 个申请 → 1 成功 1 失败；重复结算 10 次 → 接单人余额只增一次。
  - 375px 下委托详情、钱包页无横向滚动，样式不变。

### 5.3 验证关卡（P3 退出条件，即 M3）

1. 委托完整流程可用；订单号唯一、时间线正确。
2. 并发选定仅 1 人成功；余额不足禁止选定；取消退款余额恢复。
3. 重复完成/结算不重复打款；钱包与流水汇总一致（`balance = Σ收入 - Σ支出`，`frozen` 与冻结委托一致）。
4. 非法状态流转返回 `INVALID_STATE_TRANSITION`；第三方操作 403。
5. 过期委托不可申请，状态「已过期」。
6. 留言仅双方可见；钱包/流水仅本人可见。
7. 评价规则正确（4-5 +1、1-2 -2、3 不变、0~100），每方一次。

### 5.4 失败回退动作

| 失败点 | 回退动作 | 目标时间 |
|---|---|---|
| 冻结/结算金额错误 | 立即关闭 `features.write`；用对账 SQL 计算差异，人工修正受影响钱包并写审计 | 30 分钟 |
| 并发选定出现双选中 | 检查部分唯一索引是否生效；回滚函数版本；重算 `bids/commissions` 状态 | 1 小时 |
| 重复打款 | 停用结算函数，回退到上一函数版本；按 `order_no` 去重流水并冲正 | 1 小时 |
| 状态机误流转 | 回退 `commissions-status` 函数；用审计日志恢复状态 | 1 小时 |
| 前端钱包页异常 | 回退 `mine.js/commission.js`；钱包数据仍可通过接口查询 | 5 分钟 |

---
## 6. 阶段 P4：闲置交易链路

### 6.1 阶段目标与范围

打通「发布闲置 → 买家想要 → 卖家接受预订（其余自动拒绝）→ 买家模拟支付（双流水）→ 已售出 / 下架 / 重新上架 / 编辑价格」全流程；验证并发支付仅一笔成功、余额与流水一致、联系方式仅交易双方可见（REQ-GOODS-01~14）。

### 6.2 任务清单

#### T-P4-01 实现闲置发布、编辑与上下架

- **所属阶段**：P4 ｜ **优先级**：高 ｜ **工作量**：L ｜ **前置**：T-P3-09
- **涉及文件**：
  - `supabase/functions/goods-create/index.ts`（新建）
  - `supabase/functions/goods-update/index.ts`（新建）
  - `supabase/migrations/20261127002500_goods_functions.sql`（新建，`create_goods()`、`update_goods()`、`toggle_goods_shelf()`）
- **实现要点**：
  1. 发布：校验标题 1~80、描述 1~1000、分类 7 类、成色 5 档、售价 >0、原价 ≥0、地点 1~100；实名；生成 `orderNo`（`GD` + 序列）；初始「在售」。
  2. 编辑：仅卖家；「在售/已下架」可改 `price/origin`，`price>0`；「已售出」禁止编辑、下架、再购买。
  3. 上下架：仅「在售 ↔ 已下架」切换；已售出重新上架 → 409。
  4. 联系方式 `contact` 仅交易双方可读；写审计（编辑价格/下架）。
- **验收标准**：
  - 发布成功列表出现「在售」，订单号唯一；成色非法 → 400。
  - 已售出物品调用下架/编辑 → 409；已下架可重新上架。
  - 非卖家编辑 → 403；售价 0 → 400。

#### T-P4-02 实现「想要」创建、接受与拒绝（原子互斥）

- **所属阶段**：P4 ｜ **优先级**：高 ｜ **工作量**：L ｜ **前置**：T-P4-01
- **涉及文件**：
  - `supabase/migrations/20261127002600_want_functions.sql`（新建，`create_want()`、`accept_want()`、`reject_want()`）
  - `supabase/functions/wants-create/index.ts`（新建）
  - `supabase/functions/wants-accept/index.ts`（新建，含 accept/reject 路由）
- **实现要点**：
  1. 创建：非卖家本人、物品「在售」、实名、该买家无待处理想要；`note ≤200`；写 `wants(status='待处理')`，通知卖家「有人想要」。
  2. 接受：仅卖家；锁物品与 want；物品置「已预订」并绑定 `buyer_id`；其余「待处理」want 置「已拒绝」；通知被接受买家与其他被拒买家。
  3. 拒绝：仅卖家；仅更新该 want「已拒绝」，物品仍「在售」。
  4. 部分唯一约束 `(goods_id,user_id) where status='待处理'` 防重复。
- **验收标准**：
  - 买家提交想要 → 卖家收到通知；对自己物品想要 → 403。
  - 接受后物品「已预订」，其他 want「已拒绝」，`buyer_id` 为该买家。
  - 拒绝后物品仍「在售」，其他 want 不受影响。
  - 重复提交待处理想要 → 409 `DUPLICATE`。

#### T-P4-03 实现闲置模拟支付（扣款 + 加款 + 双流水 + 幂等）

- **所属阶段**：P4 ｜ **优先级**：高 ｜ **工作量**：L ｜ **前置**：T-P4-02
- **涉及文件**：
  - `supabase/migrations/20261127002700_goods_pay.sql`（新建，`pay_goods()`）
  - `supabase/functions/goods-pay/index.ts`（新建）
- **实现要点**：
  1. 锁顺序：`goods → 买家钱包 → 卖家钱包`；校验非卖家、状态「在售」或「已预订且买家本人」、未售出/未下架、买家余额 ≥ 售价。
  2. 事务内：扣买家、加卖家；物品「已售出」、`buyer_id`、`sold_at`；写买家支出「闲置购买」与卖家收入「闲置收入」两条流水；其他「待处理」want 置「已拒绝」；通知卖家「闲置售出」。
  3. 幂等：`Idempotency-Key` + `order_no+type+from+to` 唯一；重复支付返回首次结果，不重复扣款。
  4. 余额不足 → 409，不扣款、不改状态；他人已预订 → 409 `INVALID_STATE_TRANSITION`。
- **验收标准**：
  - 支付成功 → 买家余额减、卖家余额加、两条流水、状态「已售出」。
  - 两名买家并发支付同一物品 → 1 成功 1 失败，余额只扣一次。
  - 重复提交同一幂等键 → 返回首次结果，流水条数不变。
  - 对已售出物品再次支付 → 409。

#### T-P4-04 实现闲置收藏、举报与通知接线

- **所属阶段**：P4 ｜ **优先级**：中 ｜ **工作量**：S ｜ **前置**：T-P4-03、T-P2-03
- **涉及文件**：
  - `supabase/migrations/20261127002800_goods_interactions.sql`（新建）
  - `supabase/functions/goods-interact/index.ts`（新建，collect/report 路由）
- **实现要点**：
  1. 收藏/取消复用 `toggle_collect('goods', id)`，返回 `{collected,collectCount}`；未登录 401。
  2. 举报复用 `create_report('goods', id, reason)`，写待处理记录并累加 `report_count`。
  3. 通知：预订、接受、售出三类事件通知卖家/买家；失败写 outbox。
- **验收标准**：
  - 收藏闲置后「我的闲置-收藏」出现（P5 验证）；取消后消失。
  - 举报后后台举报列表出现「待处理」。
  - 支付成功后卖家收到「闲置售出」通知。

#### T-P4-05 接线 `service.js` 闲置写方法与缓存失效

- **所属阶段**：P4 ｜ **优先级**：高 ｜ **工作量**：M ｜ **前置**：T-P4-04
- **涉及文件**：`js/service.js`（修改）
- **实现要点**：
  1. `S.Goods.create/update/offshelf/onshelf/collect/want/acceptWant/rejectWant/pay/report` 全部 `async`；`pay` 生成并复用 `Idempotency-Key`。
  2. `acceptWant` 返回 `{ok,goods,want}`，不再依赖前端 `Store.find('goodsWants')` 查 `goodsId`。
  3. 写成功后失效：商品列表、商品详情、钱包、流水、通知、我的闲置相关键。
  4. 失败不改缓存；支付失败保留原状态。
- **验收标准**：
  - `await S.Goods.pay(id)` 成功返回 `{ok:true,goods,transactions,wallet}`；余额不足返回 `{ok:false,code:'INSUFFICIENT_BALANCE'}`。
  - 支付成功后商品详情与钱包立即刷新，旧缓存不残留。
  - `S.Goods.acceptWant(wid)` 不传 goodsId 也能正确定位并返回物品。

#### T-P4-06 接线闲置页面，保持现有交互

- **所属阶段**：P4 ｜ **优先级**：高 ｜ **工作量**：L ｜ **前置**：T-P4-05
- **涉及文件**：`js/pages/goods.js`（修改，约 30 行）
- **实现要点**：
  1. `_submit/_want/_pay/_collect/_report/_off/_on/_edit/_acceptWant/_rejectWant` 改 `async` 并 `await`；成功后 `Router.go` 刷新。
  2. `_acceptWant` 用返回的 `goods.id` 跳转，移除 `Store.find('goodsWants',wid).goodsId` 的本地依赖。
  3. 详情使用服务端 `wants` 列表（卖家看全部待处理、买家看本人）；收藏用 `g.collectedByMe`。
  4. 保留商品网格、胶囊筛选、价格/原价编辑弹窗样式。
- **验收标准**：
  - 卖家在详情「接受预订」后跳转正确，其他想要显示「已拒绝」。
  - 买家「模拟支付」后状态变「已售出」，按钮变为不可操作。
  - 编辑价格/下架/重新上架均生效且页面刷新。
  - 375px 商品网格无横向滚动。

#### T-P4-07 P4 支付并发与双流水验收

- **所属阶段**：P4 ｜ **优先级**：高 ｜ **工作量**：M ｜ **前置**：T-P4-06
- **涉及文件**：
  - `scripts/test-concurrency.mjs`（修改，增加闲置支付并发用例）
  - `docs/test/p4-checklist.md`（新建，记录结果）
- **实现要点**：
  1. 脚本创建 1 件物品、2 个买家（余额充足），并发调用 `pay`，打印成功/失败数量与最终余额。
  2. 重复调用同一 `Idempotency-Key` 10 次，统计流水条数。
  3. 验证「已预订他人」场景：买家 C 在 B 预订后支付 → 409。
- **验收标准**：
  - 并发支付结果：1 成功、1 失败；卖家余额只增加一次；流水 2 条。
  - 重复支付流水条数不变；物品仅一条「已售出」记录。
  - 已售出物品无法下架/重新上架/再次支付。

### 6.3 验证关卡（P4 退出条件）

1. 闲置完整流程可用：发布 → 想要 → 接受 → 支付 → 已售出。
2. 并发支付仅一笔成功，双流水正确，余额不为负。
3. 已售出禁止编辑/下架/再买；已下架可重新上架。
4. 联系方式仅交易双方可见；未登录收藏 401。
5. 预订/接受/售出通知正确；后台举报列表出现闲置举报。
6. UI 与 P1/P3 一致，胶囊标签与商品网格保持。

### 6.4 失败回退动作

| 失败点 | 回退动作 | 目标时间 |
|---|---|---|
| 并发支付重复扣款 | 关闭 `features.write`；按 `order_no` 查重并冲正多扣金额；修复锁顺序 | 1 小时 |
| 预订互斥失效 | 回退 `accept_want` 函数；手动重置物品状态与 want | 1 小时 |
| 联系方式泄露 | 立即下线 `goods_public.contact`（置空），修复视图后重发 | 30 分钟 |
| 前端支付按钮异常 | 回退 `goods.js/service.js`；保留只读 | 5 分钟 |

---

## 7. 阶段 P5：我的与通知

### 7.1 阶段目标与范围

让「我的」七个 Tab（资料/实名/关注粉丝/点赞/讨论/收藏/委托/闲置/钱包）与通知页完全基于服务端数据；通知未读数 30s 轮询、已读跳转、已删对象提示、多标签会话同步（REQ-USER-01~09、REQ-NOTI-01~08、REQ-WALLET-04）。

### 7.2 任务清单

#### T-P5-01 实现 me 子资源查询接口

- **所属阶段**：P5 ｜ **优先级**：高 ｜ **工作量**：L ｜ **前置**：T-P3-09、T-P4-07
- **涉及文件**：
  - `supabase/functions/me/index.ts`（新建）
  - `supabase/migrations/20261127002900_me_views.sql`（新建：`v_my_likes`、`v_my_discussions`、`v_my_collections`、`v_my_commissions`、`v_my_goods`）
  - `js/api.js`（修改：me 路由映射）
- **实现要点**：
  1. `GET /api/users/me` 返回本人完整资料 + `stats`（帖子/委托/闲置/关注/粉丝数）+ 钱包摘要。
  2. `GET /api/users/me/likes|discussions|collections?type=|follows|fans` 分页；`likes` 为「我点赞的帖子/评论」关联内容，`discussions` 为我参与评论的帖子。
  3. `/api/commissions?publisher=me|acceptedBy=me|collectedBy=me`、`/api/goods?seller=me|buyer=me|wanted=me|collectedBy=me` 由 PostgREST + RLS 过滤，不新增接口编号。
  4. 所有返回脱敏（他人学号/手机号掩码），不含密码/role 敏感字段（本人可含 role）。
- **验收标准**：
  - 登录用户请求 `GET /api/users/me` 返回 stats 与钱包，字段完整。
  - 「我的收藏」按 type 返回帖子/委托/闲置三类；分页正常。
  - 用户 A 无法通过参数读取 B 的 likes/collections（RLS 过滤为空）。

#### T-P5-02 实现资料修改、实名认证与关注接口

- **所属阶段**：P5 ｜ **优先级**：高 ｜ **工作量**：M ｜ **前置**：T-P5-01
- **涉及文件**：
  - `supabase/functions/users-me/index.ts`（新建，PATCH/verify）
  - `supabase/functions/follows/index.ts`（新建，POST/DELETE）
  - `supabase/migrations/20261127003000_profile_functions.sql`（新建，`update_profile()`、`verify_profile()`、`toggle_follow()`）
- **实现要点**：
  1. `PATCH /api/users/me`：白名单字段 `name,class,phone,bio,avatar,college`；忽略 `sid/role/isAdmin/credit/banned`；姓名/班级非空、手机号 11 位；写审计。
  2. `POST /api/users/me/verify`：校验姓名/学号/班级/手机号；幂等；同一学号被他人认证 → `IDENTITY_CONFLICT`；成功 `verified=true`。
  3. `POST/DELETE /api/users/:id/follow`：不可自关注、重复关注幂等、生成/删除关注通知；返回 `{following,followCount}`。
- **验收标准**：
  - 提交新学号被忽略或返回「学号不可修改」；`isAdmin:true` 被忽略。
  - 认证前发帖 403，认证后成功。
  - 关注后对方粉丝数 +1 并收到通知；重复关注不重复通知；取关后 -1。

#### T-P5-03 改造「我的」页面七个 Tab 数据源

- **所属阶段**：P5 ｜ **优先级**：高 ｜ **工作量**：L ｜ **前置**：T-P5-02
- **涉及文件**：`js/pages/mine.js`（修改，约 45 行）
- **实现要点**：
  1. `mine()`、`profile()`、`verify()`、`follows/fans`、`likes`、`discuss`、`collect`、`myCommission`、`myGoods`、`wallet` 改 `async`，分别调用对应 me 子资源。
  2. `_saveProfile/_follow/_unfollow/verifyDemo` 改 `async`；`verifyDemo` 改为调用真实 `verify`（演示资料仍需规则校验）。
  3. 移除 `Store.reset()` 的「清空演示数据并恢复种子」入口（或仅管理员可见，经管理端接口执行）；避免普通用户重置共享库。
  4. 保留页面 DOM/类名；统计数字用服务端 `stats`，不再遍历全表。
- **验收标准**：
  - 七个 Tab 均能加载真实数据；收藏/点赞/讨论条数与服务端一致。
  - 修改资料后页面立即刷新；手机号格式错误提示字段错误。
  - 普通用户看不到「清空演示数据」按钮；管理员入口仍指向 `admin.html`。

#### T-P5-04 改造通知页面与已读跳转

- **所属阶段**：P5 ｜ **优先级**：高 ｜ **工作量**：M ｜ **前置**：T-P2-05、T-P5-03
- **涉及文件**：`js/pages/mine.js`（修改 `notifications`）
- **实现要点**：
  1. `notifications()` 改 `async`：`await S.Notif.list({page})`，展示未读数与倒序列表。
  2. 点击单条：`await S.Notif.read(id)` → 按 `refType` 跳转 `post/commission/goods/user`；`refExists=false` 提示「内容已删除」并留在通知页。
  3. 「全部已读」`await S.Notif.readAll()`，红点清零。
  4. 通知类型图标/文案沿用现有组件，新增类型（订单状态）用现有 `.tag` 样式。
- **验收标准**：
  - 未读 3 条 → 页面显示 3 与红点；点击 1 条后变 2。
  - 点击已删帖通知 → Toast「内容已删除」，不跳转、不白屏。
  - 全部已读后红点消失，列表全部已读。

#### T-P5-05 完善 30s 轮询与多标签会话同步

- **所属阶段**：P5 ｜ **优先级**：中 ｜ **工作量**：M ｜ **前置**：T-P5-04
- **涉及文件**：
  - `js/app.js`（修改：`startUnreadPolling`、`visibilitychange`）
  - `js/session.js`（修改：`storage` 事件）
  - `js/components.js`（修改：铃铛红点读 `Sess`）
- **实现要点**：
  1. 页面可见且已登录时每 30s 调 `S.Notif.refreshUnread()`；页面隐藏暂停；恢复时立即刷新一次。
  2. 未读数变化时更新 `Sess` 与铃铛红点；不重新渲染整页。
  3. 多标签：一个标签登出/登录，其他标签通过 `storage` 事件同步清空/写入 `Sess` 并跳登录或刷新。
  4. 轮询失败静默重试，不弹 Toast；连续失败进入降级但仍保留读。
- **验收标准**：
  - 他人点赞后 30s 内另一浏览器红点出现（同一浏览器两标签也可）。
  - 切到其他标签 60s 后 Network 无轮询；切回立即出现一次。
  - 标签 A 登出 → 标签 B 自动回登录页；标签 A 登录 → 标签 B 刷新后为登录态。

#### T-P5-06 P5 个人中心与通知验收

- **所属阶段**：P5 ｜ **优先级**：高 ｜ **工作量**：M ｜ **前置**：T-P5-05
- **涉及文件**：`docs/test/p5-checklist.md`（新建，记录结果）
- **实现要点**：
  1. 逐项验证七个 Tab、资料修改、实名、关注/粉丝、钱包、通知。
  2. 验证跨用户隔离：A 的收藏/点赞/通知不出现在 B。
  3. 验证多标签与轮询。
- **验收标准**：
  - 「我的」七个 Tab 全部可用，数据与数据库一致。
  - 通知未读数 30s 内更新、已读/全部已读正确、已删提示正确。
  - 多标签登出同步；375px 无横向滚动。

### 7.3 验证关卡（P5 退出条件，即 M4）

1. 「我的」七个 Tab 数据正确；资料修改、实名、关注/粉丝可用。
2. 通知未读数 30s 内更新；已读/全部已读/已删提示正确；越权读取 403。
3. 多标签会话同步；钱包余额与流水一致。
4. 普通用户无法重置共享库；管理员入口正常。
5. 闲置交易与委托交易在「我的」中正确归类。

### 7.4 失败回退动作

| 失败点 | 回退动作 | 目标时间 |
|---|---|---|
| me 接口 500 | 回退 `me/index.ts`；「我的」退回缓存只读展示 | 10 分钟 |
| 轮询压力过大 | 把 `pollInterval` 调到 60s，或仅在通知页轮询 | 10 分钟 |
| 多标签同步误登出 | 移除 `storage` 监听，保留手动刷新；修复后恢复 | 1 小时 |
| 数据归属错误 | 用 `auth.uid()` 重查并修复 RLS；受影响用户数据人工核对 | 1 小时 |

---
## 8. 阶段 P6：管理后台

### 8.1 阶段目标与范围

让 `admin.html` 六个视图（看板/内容审计/用户/订单/举报/审计日志）全部走服务端；管理员角色由 JWT + RLS 双重校验；匿名追溯、禁言、信用调整、内容删除全部写不可篡改审计（REQ-ADMIN-01~13）。

### 8.2 任务清单

#### T-P6-01 实现管理端看板统计

- **所属阶段**：P6 ｜ **优先级**：高 ｜ **工作量**：L ｜ **前置**：T-P4-07
- **涉及文件**：
  - `supabase/functions/admin-stats/index.ts`（新建）
  - `supabase/migrations/20261127003100_admin_stats.sql`（新建，`admin_stats()`）
- **实现要点**：
  1. 单次聚合 SQL 返回：用户数、帖子数、委托数、闲置数、成交金额、待处理举报数、交易笔数、评价数。
  2. 成交金额口径 = 「委托结算」+「闲置购买」，排除「委托退款」；状态分布之和等于对应总数；热门标签 Top 10；最近交易 10 条。
  3. 首行 `is_admin()` 校验，非管理员 403；只读不写审计；60s 缓存可选。
- **验收标准**：
  - 管理员调用返回全部字段；数值与 `select count(*)` 一致。
  - 普通用户调用 → 403 `FORBIDDEN`。
  - 成交金额与流水汇总（结算+购买）一致。

#### T-P6-02 实现内容审计、检索与匿名追溯

- **所属阶段**：P6 ｜ **优先级**：高 ｜ **工作量**：L ｜ **前置**：T-P6-01
- **涉及文件**：
  - `supabase/functions/admin-content/index.ts`（新建）
  - `supabase/migrations/20261127003200_admin_content.sql`（新建，`admin_trace_author()`）
- **实现要点**：
  1. `GET /api/admin/content?kw&type&page` 返回帖子/评论/闲置（含真实作者姓名/学号/班级/手机号），支持按真实姓名/学号/班级检索。
  2. 匿名追溯：`admin_trace_author(post_id)` 返回真实作者，写 `audit_logs(action='anonymous_trace',operator,ip,target)`；前端只读展示。
  3. 内容列表分页 20，含状态（`active/deleted`）；删除内容不出现在默认列表。
- **验收标准**：
  - 管理员查看匿名帖可见真实作者；`audit_logs` 新增 1 条追溯记录。
  - 输入学号检索 → 返回该用户全部内容（帖子/评论/闲置）。
  - 普通用户调用 → 403；追溯接口不对外暴露 500/堆栈。

#### T-P6-03 实现管理端内容删除与下架

- **所属阶段**：P6 ｜ **优先级**：高 ｜ **工作量**：M ｜ **前置**：T-P6-02
- **涉及文件**：
  - `supabase/functions/admin-moderate/index.ts`（新建，`DELETE /posts/:id`、`DELETE /comments/:id`、`PATCH /goods/:id/offshelf`）
  - `supabase/migrations/20261127003300_admin_moderate.sql`（新建，`admin_delete_post()`、`admin_delete_comment()`、`admin_offshelf_goods()`）
- **实现要点**：
  1. 管理员可软删除帖子/评论、下架闲置；写 `status='deleted'` 或 `已下架`；记录 `reason`。
  2. 每次操作写审计（操作人、动作、对象、原因、IP、时间）；不可修改。
  3. 删除后前台不可见；已售出闲置禁止下架返回 409。
- **验收标准**：
  - 管理员删帖 → 前台详情 404，`audit_logs` 新增记录。
  - 普通用户调用 → 403；重复删除幂等。
  - 已售出闲置下架 → 409。

#### T-P6-04 实现用户管理（列表、禁言、信用分）

- **所属阶段**：P6 ｜ **优先级**：高 ｜ **工作量**：M ｜ **前置**：T-P6-01
- **涉及文件**：
  - `supabase/functions/admin-users/index.ts`（新建）
  - `supabase/migrations/20261127003400_admin_users.sql`（新建，`admin_ban_user()`、`admin_set_credit()`）
- **实现要点**：
  1. `GET /api/admin/users?kw&page` 返回完整学号/手机号、实名、信用、禁言状态、注册时间；分页 20。
  2. `PATCH /users/:id/ban`：`banned=true/false` + 原因；立即生效（下一次写 403、登录被拒）。
  3. `PATCH /users/:id/credit`：`clamp(0,100)`；写审计；返回最新信用。
  4. 禁止通过该接口修改 `role`（REQ-ADMIN-13）。
- **验收标准**：
  - 禁言后该用户登录 → 403，已登录会话写操作 → 403。
  - 设置信用 150 → 结果 100；-10 → 0；审计有记录。
  - 请求体带 `role:'admin'` 被忽略，角色不变。

#### T-P6-05 实现订单管理、举报处理与审计日志查询

- **所属阶段**：P6 ｜ **优先级**：高 ｜ **工作量**：L ｜ **前置**：T-P6-03、T-P6-04
- **涉及文件**：
  - `supabase/functions/admin-orders/index.ts`（新建）
  - `supabase/functions/admin-reports/index.ts`（新建）
  - `supabase/functions/admin-audit-logs/index.ts`（新建）
  - `supabase/migrations/20261127003500_admin_queries.sql`（新建）
- **实现要点**：
  1. `GET /api/admin/orders?type=commission|goods|transaction&page`：订单号、金额、状态、时间、双方用户；流水金额合计与看板口径一致。
  2. `GET /api/admin/reports?status&page`：待处理优先；`PATCH /reports/:id` 支持 `mark`（标记已核实）与 `delete`（删除/下架内容），更新 `status='已处理'` 与 `result`。
  3. `GET /api/admin/audit-logs?page`：倒序、每页 20、只读；普通用户 403；无 UPDATE/DELETE 权限。
- **验收标准**：
  - 举报处理后状态「已处理」，选择删除时内容不可见。
  - 审计日志 45 条 → 3 页；排序为时间倒序；管理员可读，普通用户 403。
  - 订单金额合计与看板成交金额一致。

#### T-P6-06 改造 `admin.js` 六视图并完成 P6 验收

- **所属阶段**：P6 ｜ **优先级**：高 ｜ **工作量**：L ｜ **前置**：T-P6-05
- **涉及文件**：`js/admin.js`（修改，约 60 行）
- **实现要点**：
  1. `loginView/bindLogin` 去掉 `admin/admin123` 预填与提示，改学号/密码；`await S.Auth.login` 后校验 `Sess.user.role==='admin'`，非管理员提示「仅管理员可进入」并清会话。
  2. `viewDashboard/viewContent/viewUser/viewOrder/viewReport/viewAudit` 改 `async`，分别调用 `S.Admin.stats/content/users/orders/reports/logs`；加载时显示 `loadingState`。
  3. `_delPost/_delComment/_offGoods/_ban/_credit/_handleReport/_searchContent/_trace` 改 `async`，操作成功后重新拉取当前视图。
  4. 令牌过期：`api.js` 刷新失败 → 清 `Sess` → 后台登录页，保留当前菜单。
- **验收标准**：
  - 管理员登录后台可见六视图；普通用户登录 → 提示无权限，不加载任何管理数据。
  - 删除/禁言/信用/举报处理后列表刷新且审计有记录。
  - 后台不再出现默认密码提示；375px 后台表格可横向滚动但页面不破版。

### 8.3 验证关卡（P6 退出条件，即 M5）

1. 管理员六视图可用，数值与数据库一致。
2. 普通用户访问任意 `/api/admin/*` → 403；后台登录非管理员被拒。
3. 匿名追溯真实作者并写审计；审计日志只读、倒序、分页 20。
4. 删除/下架/禁言/信用调整立即生效并有审计。
5. 订单三类数据与看板成交金额口径一致。
6. `admin.html` 无默认密码、无全紫按钮。

### 8.4 失败回退动作

| 失败点 | 回退动作 | 目标时间 |
|---|---|---|
| 管理接口越权 | 立即撤销相关函数执行权限；回退 `admin-*` 函数；跑 RLS 用例 | 30 分钟 |
| 统计口径不一致 | 以数据库聚合结果为准，前端不本地计算；修正 SQL 后重发 | 1 小时 |
| 审计被修改 | 用触发器阻断；从备份恢复最近审计；排查权限 | 1 小时 |
| 后台白屏 | 回退 `admin.js`；管理功能仍可通过 API 操作 | 5 分钟 |

---

## 9. 阶段 P7：旧数据迁移与降级

### 9.1 阶段目标与范围

让老用户把浏览器 `campushub_db_v1` 中**属于本人**的数据幂等导入云端；迁移失败保留本地快照；提供跳过与重试；完善只读降级、缓存恢复与多标签行为（REQ-MIG-01~10）。

### 9.2 任务清单

#### T-P7-01 实现本地数据迁移 Edge 与幂等表

- **所属阶段**：P7 ｜ **优先级**：高 ｜ **工作量**：L ｜ **前置**：T-P5-06、T-P6-06、T-P0-02
- **涉及文件**：
  - `supabase/functions/migrations-local/index.ts`（新建）
  - `supabase/migrations/20261127003600_migration_functions.sql`（新建，`migrate_local_batch()`）
- **实现要点**：
  1. 入参 `{migrateId,snapshot,options}`；校验登录、`migrateId = hash(uid + 旧库哈希 + schemaVersion)`；单次 ≤2MB，超出分批。
  2. 只导入当前用户归属数据：资料→帖子→评论→委托→申请→闲置→想要→点赞/收藏/关注→评价→通知；其他用户与种子数据不导入。
  3. 去重：`legacy_map(user_id,entity,legacy_id)` + 业务唯一键；`migration_runs(user_id,migrate_id)` 唯一，重复请求返回上次结果。
  4. 钱包余额默认不导入（防篡改）；图片 Base64 先记录到 `failed` 或 `legacy_images`，不阻断文本；每批一个事务，返回 `imported/failed/skipped`。
- **验收标准**：
  - 同一 `migrateId` 请求两次 → 第二次返回 `skipped`，数据条数不变。
  - 只迁移本人数据：旧库中其他演示用户帖子不进入当前账号。
  - 模拟一条非法记录 → 其他条目成功，`failed` 含原因。
  - 迁移后本地 `campushub_db_v1` 仍存在。

#### T-P7-02 实现迁移向导前端（检测、快照、导入、重试、跳过）

- **所属阶段**：P7 ｜ **优先级**：高 ｜ **工作量**：L ｜ **前置**：T-P7-01
- **涉及文件**：
  - `js/migration.js`（新建）
  - `js/app.js`（修改：登录后检测与调用向导）
  - `index.html`（修改：插入 `js/migration.js`，1 行）
- **实现要点**：
  1. 首次登录检测 `localStorage['campushub_db_v1']` 与 `campushub_migrated_v2:<uid>`；有旧库且未迁移 → 弹出现有 `.card`/`U.modal` 风格提示「发现本地数据，是否导入云端？」。
  2. 用户确认前复制 `campushub_db_v1_backup_<timestamp>`；计算 `migrateId`、归属清单；调 `POST /api/migrations/local`。
  3. 结果页展示 `imported/failed/skipped`，失败项可「重试失败项」；可「稍后」「不再提示」（写 `skipped`）。
  4. 成功后写 `campushub_migrated_v2:<uid>=done`；刷新不再提示；「我的-关于」提供手动重新导入入口。
- **验收标准**：
  - 首次登录出现导入提示；选择「稍后」后本次不导入，刷新仍提示；选择「不再提示」后不再出现。
  - 导入成功 → 「我的帖子/委托/闲置」出现旧数据；再次进入不提示。
  - 导入失败 → 本地原库与备份均存在，可重试。

#### T-P7-03 完善只读降级、重试与写操作禁用

- **所属阶段**：P7 ｜ **优先级**：高 ｜ **工作量**：M ｜ **前置**：T-P7-02
- **涉及文件**：
  - `js/api.js`（修改：失败计数与降级判定）
  - `js/app.js`（修改：横幅、写操作拦截）
  - `js/service.js`（修改：写方法统一前置校验）
  - `css/style.css`（修改：追加 `.degraded-banner` 约 6 行）
- **实现要点**：
  1. 触发降级：`apiBase` 为空、`/api/health` 失败、连续 3 次请求失败、`navigator.onLine=false`；横幅复用 `.card` 视觉，文案区分「只读模式」「当前离线」。
  2. 写操作统一在 `service.js` 入口检查 `Sess.mode`，非 `online` 返回 `{ok:false,code:'OFFLINE_READONLY'}` 并 Toast；不逐个页面改按钮。
  3. 超时/5xx 重试 2 次（300ms/900ms）；401 刷新重放一次；403/409/429 不重试；不得静默成功。
  4. 恢复在线后自动解除降级并刷新当前页数据。
- **验收标准**：
  - 断网后刷新 → 显示缓存 + 「当前离线」横幅；点击发帖/支付 → 提示「当前只读」，无请求发出。
  - 恢复网络 → 横幅消失，写操作恢复可用。
  - 模拟单次超时 → 自动重试，成功时不提示失败；3 次失败才提示。

#### T-P7-04 缓存版本、按用户隔离与旧库只读保护

- **所属阶段**：P7 ｜ **优先级**：中 ｜ **工作量**：M ｜ **前置**：T-P7-03
- **涉及文件**：
  - `js/store.js`（修改）
  - `js/session.js`（修改）
- **实现要点**：
  1. 快照键 `campushub_cache_v2:<uid>`，带 `schemaVersion` 与 `savedAt`；版本不匹配或超过 7 天则丢弃。
  2. 单条响应 ≤200KB、总量 ≤4MB，超限按最近最少使用淘汰；不缓存手机号/学号完整值。
  3. `campushub_db_v1` 全程只读；代码中不存在对它的 `setItem`；`Store.reset()` 只清 `campushub_cache_v2`。
  4. 登出时清理当前用户快照（或保留但不可读），避免串号。
- **验收标准**：
  - 切换账号后列表不出现上一账号的私有数据（通知/钱包）。
  - 本地存储超限时自动淘汰，页面不报 `QuotaExceededError`。
  - 全仓库搜索 `campushub_db_v1` 无 `setItem` 调用（除备份键）。

#### T-P7-05 P7 迁移与降级验收

- **所属阶段**：P7 ｜ **优先级**：高 ｜ **工作量**：M ｜ **前置**：T-P7-04
- **涉及文件**：`docs/test/p7-checklist.md`（新建，记录结果）
- **实现要点**：
  1. 构造一份旧库（含本人帖子/委托/闲置/通知/2 个演示用户），执行两次导入。
  2. 模拟网络中断与非法字段，验证失败清单与本地保留。
  3. 断网/健康检查失败/恢复三种状态验证横幅与写禁用。
- **验收标准**：
  - 连续导入两次数据条数不变，第二次返回 `skipped`。
  - 失败保留本地快照；跳过后不再提示；可手动重新导入。
  - 断网只读、恢复后可写；缓存按用户隔离。

### 9.3 验证关卡（M6 前置条件之一）

1. 首次登录检测旧库并提示；导入/稍后/不再提示三条路径可用。
2. 两次导入幂等；只导入本人数据；失败项可重试；本地原库与备份保留。
3. 断网/健康检查失败显示只读横幅，写操作被拦截；恢复后自动解除。
4. 缓存按用户隔离，切换账号不串数据；`campushub_db_v1` 不被写入。

### 9.4 失败回退动作

| 失败点 | 回退动作 | 目标时间 |
|---|---|---|
| 迁移重复/归属错误 | 用 `migration_runs` 定位批次，删除该批新记录；重置 `campushub_migrated_v2:<uid>`；保留本地 | 1 小时 |
| 迁移接口 500 | 关闭迁移入口（`features.migrate=false`），前端隐藏向导 | 10 分钟 |
| 降级误判（在线被当离线） | 调高失败阈值到 5 次；提供「重试连接」按钮 | 10 分钟 |
| 缓存串号 | 立即清 `campushub_cache_v2:*`；修正键名后重发 | 30 分钟 |

---
## 10. 阶段 P8：AI 代理与图片上传（可选能力）

### 10.1 阶段目标与范围

保留本地 AI 规则引擎作为兜底；若配置模型则经后端代理，前端零密钥；图片从 Base64 入库改为 Storage 直传，限制类型/大小并压缩（REQ-AI-01~05、REQ-DEP-12、API-57/API-60）。本阶段能力可由 `features.ai/upload` 开关关闭，不影响主链路。

### 10.2 任务清单

#### T-P8-01 实现 AI 代理函数 `ai-chat`

- **所属阶段**：P8 ｜ **优先级**：低 ｜ **工作量**：M ｜ **前置**：T-P2-07、U-09
- **涉及文件**：`supabase/functions/ai-chat/index.ts`（新建）
- **实现要点**：
  1. 登录校验；入参 `{message,context?}`；限流（用户 10 次/分钟）。
  2. 读取 `AI_API_KEY/AI_MODEL/AI_BASE_URL`（未配置直接返回 `{degraded:true}`，不报错）；8s 超时；失败返回 `degraded:true` 与通用提示。
  3. 服务端只返回 `{text,cards?,action?,degraded}`；日志脱敏，不记录完整提问中的手机号/学号。
  4. 委托推荐基于「待接单」委托实时查询（`commissions` 表），不用前端缓存。
- **验收标准**：
  - 未配置 AI Key → 返回 `degraded:true`，前端回落本地规则；接口不 500。
  - 配置 Key 后提问 → 返回文本；`js/` 中无模型 Key。
  - 超过 10 次/分钟 → 429 `RATE_LIMITED`。

#### T-P8-02 前端 AI 调用与本地降级接线

- **所属阶段**：P8 ｜ **优先级**：低 ｜ **工作量**：M ｜ **前置**：T-P8-01
- **涉及文件**：
  - `js/components.js`（修改：`aiSend/renderAI`）
  - `js/ai.js`（保留，仅在必要时增加 `AI.chat` 返回结构适配）
- **实现要点**：
  1. `aiSend` 改 `async`：`features.ai=true` 时先调 `S.AI.chat(message)`，失败或 `degraded` 时回落 `AI.chat(message)`；未开启则直接本地。
  2. 快捷指令（`/找委托 /答疑 /写文案`）仍走本地规则，不依赖网络。
  3. 气泡展示「AI 服务暂不可用，已切换本地助手」；AI 会话仍按 `campushub_ai_<uid>` 本地隔离。
  4. 卡片中的委托/商品数据从缓存读，不阻塞渲染。
- **验收标准**：
  - 未配置模型时输入「选课」返回知识库答案；面板可用。
  - 注入模型超时 → 回落本地并提示，不白屏。
  - 账号 A 的 AI 会话不出现在账号 B；前端无 AI Key。

#### T-P8-03 配置 Storage 桶策略与上传函数

- **所属阶段**：P8 ｜ **优先级**：低 ｜ **工作量**：M ｜ **前置**：T-P8-02、U-05
- **涉及文件**：
  - `supabase/functions/uploads/index.ts`（新建）
  - `supabase/migrations/20261127003700_storage_policies.sql`（新建）
- **实现要点**：
  1. 桶 `campus-media` 公开读；写策略仅 `post/{uid}/...`、`goods/{uid}/...`、`avatar/{uid}...` 的本人路径。
  2. `POST /api/uploads`：校验登录、MIME（jpeg/png/webp）、≤5MB；返回 `{url,path}`；拒绝 exe/svg 等。
  3. 可选签名直传：返回 signed upload URL，前端 PUT 后回传 path；两种方式保持同一契约。
  4. 失败返回 `PAYLOAD_TOO_LARGE/UNSUPPORTED_MEDIA_TYPE`。
- **验收标准**：
  - 上传 jpg/png/webp → 返回可公网访问 URL；列表可加载。
  - 上传 6MB 文件 → 413；上传 exe → 415。
  - 用户 A 不能写入 `goods/{B}/...` 路径。

#### T-P8-04 前端图片压缩上传并替换 Base64

- **所属阶段**：P8 ｜ **优先级**：低 ｜ **工作量**：L ｜ **前置**：T-P8-03
- **涉及文件**：
  - `js/upload.js`（新建：`Upload.compress(file)`、`Upload.put(file,type)`）
  - `js/pages/forum.js`（修改：`_addImg/_submit`）
  - `js/pages/goods.js`（修改：`_addImg/_submit`）
  - `index.html`（修改：插入 `js/upload.js`，1 行）
- **实现要点**：
  1. 前端压缩到长边 1600px、质量 0.82 的 WebP（Canvas），再调 `/api/uploads`；失败保留原图并提示。
  2. 发布时 `images` 只提交 URL 数组；不再写 Base64；列表用缩略图 URL + `loading="lazy"`。
  3. 旧 Base64 图片在 P7 迁移时列为 `failed` 或上传后替换，不阻断文本。
  4. 上传按钮/预览样式沿用现有 `.img-cell`，不新增紫色按钮。
- **验收标准**：
  - 发布带图帖子/闲置 → `posts.images` 为 URL，数据库无大段 Base64；图片可公网打开。
  - 断网或上传失败 → 提示失败，文本仍可发布（图片为空或原图占位）。
  - 375px 图片预览不撑破布局。

### 10.3 验证关卡（P8 退出条件）

1. 未配置模型时本地 AI 全部快捷指令可用；配置后代理可用、失败回落。
2. 前端产物无 AI Key；`/api/ai/chat` 需登录且限流。
3. 图片上传成功、类型/大小限制生效、路径归属正确；列表使用 URL 而非 Base64。
4. `features.ai/upload=false` 时对应入口隐藏或降级，不影响论坛/委托/闲置主流程。

### 10.4 失败回退动作

| 失败点 | 回退动作 | 目标时间 |
|---|---|---|
| AI 代理超时/费用异常 | 关闭 `features.ai`，全部走本地规则；移除模型 Key | 5 分钟 |
| 上传被滥用 | 关闭 `features.upload`，发布页恢复「无图发布」；桶设只读 | 10 分钟 |
| 图片路径越权 | 收紧 Storage 策略为 `auth.uid()` 前缀；审计异常上传 | 30 分钟 |
| Base64 残留 | 迁移脚本标记并批量上传替换；失败项保留 `legacy_images` | 1 天 |

---

## 11. 阶段 P9：加固、压测与上线

### 11.1 阶段目标与范围

完成 RLS 渗透、CORS/限流、性能压测、备份恢复演练、监控告警、15 步上线验收与文档交付，达到 design 2.10.3 的 Go 条件（REQ-NFR-01~24、REQ-DEP-01~13）。

### 11.2 任务清单

#### T-P9-01 RLS 渗透测试清册与自动化用例

- **所属阶段**：P9 ｜ **优先级**：高 ｜ **工作量**：L ｜ **前置**：T-P6-06、T-P7-05
- **涉及文件**：
  - `scripts/test-rls.mjs`（新建）
  - `docs/test/rls-cases.md`（新建）
- **实现要点**：
  1. 用例覆盖：A 读/删/改 B 的帖子、评论、委托、商品、通知、钱包、流水、资料；匿名帖公开接口无作者；普通用户读审计/管理接口 403；`?token=` 401；`role` 自提无效。
  2. 用两个测试账号的真实 JWT 调 PostgREST/Functions，断言状态码与返回行数；输出通过/失败清单。
  3. 记录每个用例对应 REQ（REQ-AUTH-13、REQ-NFR-12、REQ-POST-12、REQ-ADMIN-11 等）。
- **验收标准**：
  - 脚本全部用例通过；失败用例数为 0。
  - 任一越权请求返回 403/0 行，不返回他人完整手机号/学号。
  - 匿名帖在列表/详情/搜索/通知四类接口均无真实作者。

#### T-P9-02 CORS 白名单与限流加固

- **所属阶段**：P9 ｜ **优先级**：高 ｜ **工作量**：M ｜ **前置**：T-P9-01、U-09
- **涉及文件**：
  - `supabase/functions/_shared/cors.ts`（修改）
  - `supabase/functions/_shared/rate-limit.ts`（新建）
  - `worker/index.js`（可选新建，仅在 U-09 选择 Worker 时）
- **实现要点**：
  1. CORS 精确匹配 `ALLOWED_ORIGINS`（GitHub Pages、自定义域名、localhost），非白名单预检失败且无 ACAO。
  2. 限流：登录 10 次/分钟/IP、普通写 60 次/分钟/用户、读 300 次/分钟/用户；超限 429 `RATE_LIMITED`；实现可用 `rate_limit` 表或内存计数。
  3. 若启用 Worker：校验 Origin、限流、转发 Supabase；`config.apiBase` 指向 Worker，业务代码零改动。
  4. 生产关闭调试与堆栈回显。
- **验收标准**：
  - 非白名单 Origin 预检 → 403/无 ACAO；白名单正常。
  - 1 分钟内第 11 次登录 → 429；第 61 次写 → 429。
  - 生产环境触发 500 → 响应仅 `INTERNAL_ERROR + requestId`，无堆栈。

#### T-P9-03 性能压测与索引优化

- **所属阶段**：P9 ｜ **优先级**：高 ｜ **工作量**：M ｜ **前置**：T-P9-02
- **涉及文件**：
  - `scripts/load-test.js`（新建，k6 脚本）
  - `docs/test/load-report.md`（新建，记录结果）
- **实现要点**：
  1. 场景：200 并发、每页 20 条，压列表/详情/写（发帖、点赞、支付）；记录 P50/P95/P99。
  2. 校验指标：列表 P95 ≤800ms、详情 P95 ≤500ms、写 P95 ≤1000ms（不含图片）、首屏 ≤2.5s。
  3. 根据 `EXPLAIN ANALYZE` 补索引（`posts(created_at desc)`、`commissions(status,deadline)`、`goods(status,created_at desc)`、GIN tags）。
  4. 列表只 SELECT 必要列，避免 N+1；统计接口加 60s 缓存。
- **验收标准**：
  - 压测报告显示三项 P95 达标（演示负载）；未达标项有索引/查询优化记录。
  - 搜索 1 万帖仍在可接受时间（<1s）；分页无深度偏移问题。
  - 通知轮询只查计数，CPU/请求量可控。

#### T-P9-04 备份恢复演练与钱包对账

- **所属阶段**：P9 ｜ **优先级**：高 ｜ **工作量**：M ｜ **前置**：T-P9-03、U-07
- **涉及文件**：
  - `supabase/migrations/20261127003800_reconcile.sql`（新建，`reconcile_wallets()`）
  - `docs/ops/backup-restore.md`（新建）
- **实现要点**：
  1. 对账函数：比较每个钱包 `balance` 与流水汇总（收入-支出），输出差异清单；差异 >0 告警。
  2. 确认 Supabase 每日备份/PITR 状态；在 dev 项目做一次「恢复到新项目/新时间点」演练，记录 RTO/RPO。
  3. 备份失败告警；恢复后抽样校验订单、钱包、审计。
  4. 文档记录恢复步骤、影响范围、验证 SQL。
- **验收标准**：
  - `reconcile_wallets()` 返回 0 差异（或列出已解释差异）。
  - 恢复演练 RTO ≤4h、RPO ≤24h；恢复后核心数据抽样一致。
  - `docs/ops/backup-restore.md` 步骤可被他人照做。

#### T-P9-05 监控、告警与结构化日志验证

- **所属阶段**：P9 ｜ **优先级**：中 ｜ **工作量**：M ｜ **前置**：T-P9-03
- **涉及文件**：
  - `docs/ops/monitoring.md`（新建）
  - `supabase/migrations/20261127003900_monitoring_views.sql`（新建，可选）
- **实现要点**：
  1. 健康检查每 5 分钟；连续 3 次失败告警；Edge 错误率 >1%、支付失败率、对账差异、备份失败告警。
  2. 日志字段：时间、requestId、userId、接口、耗时、结果码；密码/token/完整手机号学号脱敏。
  3. 指标：请求量、P50/P95、401/403/409/429 比例、DB 连接数、慢查询、Storage 流量、通知积压。
  4. 审计日志与运行日志分离，审计保留 180 天，通知 90 天。
- **验收标准**：
  - 任意请求可按 requestId 检索完整日志链路。
  - 人为制造 5 次健康检查失败 → 告警触发（或告警配置截图）。
  - 日志中无明文密码/token/完整手机号。

#### T-P9-06 执行上线 15 步验收

- **所属阶段**：P9 ｜ **优先级**：高 ｜ **工作量**：L ｜ **前置**：T-P9-01 ~ T-P9-05、U-02、U-06
- **涉及文件**：`docs/ops/launch-checklist.md`（新建，逐项记录结果与截图路径）
- **实现要点**：
  1. 严格按 design 2.7.7 的 15 步执行：首屏、健康检查、注册登录刷新、游客浏览、未实名、论坛闭环、委托全流程、闲置支付、通知、后台、越权、CORS、迁移幂等、断网只读、375px 视觉。
  2. 每步记录：执行时间、环境（dev/prod）、结果、requestId/截图、对应 REQ。
  3. 未通过项列入阻塞清单，修复后重跑；prod 环境重复关键 5 步。
- **验收标准**：
  - 15 步全部通过并留证据；prod 环境核心 5 步通过。
  - 未通过项为 0，或经负责人书面接受并登记风险。
  - 上线检查表可追溯每个 REQ。

#### T-P9-07 交付隐私说明、运维/回滚手册并完成 Go/No-Go 评审

- **所属阶段**：P9 ｜ **优先级**：高 ｜ **工作量**：M ｜ **前置**：T-P9-06、U-10
- **涉及文件**：
  - `PRIVACY.md`（新建，隐私说明与数据删除入口）
  - `docs/ops/runbook.md`（新建，日常运维与故障处理）
  - `docs/ops/admin-guide.md`（新建，管理员操作手册）
  - `docs/ops/rollback.md`（新建，回滚手册）
  - `docs/ops/go-no-go.md`（新建，Go/No-Go 清单与签署）
- **实现要点**：
  1. 隐私说明：采集字段、存储位置（Supabase/GitHub Pages）、保留期（通知 90 天/审计 180 天/交易长期）、删除入口、模拟交易声明。
  2. 回滚手册覆盖：前端 `git revert`、关闭 `features.write`、Edge 函数版本切换、数据库 down 脚本、备份恢复、管理员重置、迁移批次回退。
  3. Go/No-Go 按 design 2.10.3 十项逐条勾选，记录负责人与日期。
  4. 管理员手册含：看板口径、匿名追溯、禁言/信用、举报处理、种子数据开关、审计查询。
- **验收标准**：
  - 五份文档齐备且链接可从 README/交付说明访问。
  - Go/No-Go 十项全部 Go；存在 No-Go 时有明确整改责任人与期限。
  - 隐私说明在「我的-关于」可见；删除入口可用。

### 11.3 验证关卡（M6 上线条件）

1. RLS 渗透用例 100% 通过；越权全部 403/0 行。
2. CORS 非白名单预检失败；限流触发 429；生产无堆栈。
3. 列表 P95 ≤800ms、详情 ≤500ms、写 ≤1000ms；首屏 ≤2.5s。
4. 备份恢复演练 RTO ≤4h、RPO ≤24h；钱包对账 0 差异。
5. 15 步验收全通过；Go/No-Go 十项 Go；隐私/运维/回滚文档齐备。

### 11.4 失败回退动作

| 失败点 | 回退动作 | 目标时间 |
|---|---|---|
| RLS 用例失败 | 立即关闭写操作与相关读视图；修复策略后重跑，未通过不上线 | 视修复而定 |
| 性能不达标 | 加索引/减字段/加缓存；仍不达标则降级非核心功能（AI/上传） | 1 天 |
| 备份不可用 | 禁止执行破坏性迁移；补设备份后再上线 | 视平台而定 |
| 上线后严重故障 | 前端 `git revert` + Pages 重发；后端切上一函数版本；必要时恢复备份 | 5 分钟~4 小时 |
| 安全事件 | 全局吊销 refresh token、轮换 key、关闭写、修复后重开 | 立即 |

---
## 12. 现有页面最小改动清单（逐文件）

> 原则：不改 HTML 结构、不改 CSS 变量、不改卡片/胶囊/状态类名；只改数据获取与事件处理。下表为完整清单，未列出的文件一律不改。统一「不改内容」：页面 DOM 结构、`.card/.tag/.status/btn-line/btn-ghost/btn-danger` 类名、胶囊筛选条、TabBar、AI 悬浮球位置、`U.esc/U.fmtTime/U.money/U.statusTag` 用法。

| 文件 | 类型 | 具体改动点 | 改动量 | 对应任务 |
|---|---|---|---|---|
| `index.html` | 修改 | 按顺序插入 `js/config.js`、`js/api.js`、`js/session.js`；P7 插入 `js/migration.js`；P8 插入 `js/upload.js`；其余脚本顺序不变 | 每阶段 1~3 行 | T-P0-19、T-P7-02、T-P8-04 |
| `admin.html` | 修改 | 在 `utils.js` 后插入 `config.js/api.js/session.js`，再加载 `store.js/service.js/admin.js` | 3 行 | T-P0-19 |
| `css/style.css` | 修改 | 仅追加 `.degraded-banner`、加载态与错误空态少量样式，复用现有变量与 `.card` 圆角/阴影；不改 `#f7f6f9`、`#7b61ff` | 约 10 行 | T-P0-19、T-P7-03 |
| `css/pages.css` | 不改 | 页面布局与组件样式保持；如出现新增类，只做局部追加 | 0 | — |
| `js/utils.js` | 不改 | `U.V/U.validate/U.esc/U.fmtTime/U.fromNow/U.money/U.statusTag/U.paged/U.fileToBase64` 全部保留；上传压缩放入新文件避免污染 | 0 | — |
| `js/config.js` | 新建 | 环境、`apiBase/supabaseUrl/supabaseAnonKey/functionsBase/features/pollInterval/cacheTTL/version`；不含 secret | 约 40 行 | T-P0-14 |
| `js/api.js` | 新建 | 唯一出网口；Bearer、单飞刷新、重试、超时、DTO 映射、GET 缓存、幂等键、读路由映射、降级判定 | 约 300 行 | T-P0-15、T-P1-01、T-P7-03 |
| `js/session.js` | 新建 | `Sess` 快照、`campushub_session_v2`、多标签同步、`?token=` 拒绝 | 约 80 行 | T-P0-15、T-P5-05、T-P7-04 |
| `js/store.js` | 重写 | 内存表 + `hydrate/upsert/removeLocal` + `snapshot/restore`；`all/find/where` 保留；旧库只读；`reset` 只清缓存 | 约 200 行 | T-P0-16、T-P1-07、T-P7-04 |
| `js/service.js` | 重写/改造 | 保持 `S.*` 方法名；Auth/User/Post/Comment/Comm/Goods/Notif/Wallet/Search/Admin 分组改 Promise；返回结构兼容；写入口检查降级 | 约 300 行 | T-P0-17、T-P1-02、T-P2-06、T-P3-09、T-P4-05、T-P7-03 |
| `js/router.js` | 修改 | `render` 支持 Promise（先加载态再替换）、`Router.before` 守卫、竞态丢弃 | 约 15 行 | T-P0-18 |
| `js/app.js` | 修改 | `bootstrap()` 配置/健康检查/会话恢复/预取；`requireLogin` 读 `Sess`；30s 轮询；降级横幅；迁移向导入口 | 约 40 行 | T-P0-19、T-P5-05、T-P7-02、T-P7-03 |
| `js/components.js` | 修改 | `bell/renderNotif/openNotif/_readAllNotif` 读 `Sess` 与异步接口；`postItem/commItem/goodsItem` 用计数/作者摘要；`paged/loadMore` 支持服务端分页；`aiSend` 异步与本地回落 | 约 20 行 | T-P1-07、T-P2-07、T-P5-05、T-P8-02 |
| `js/ai.js` | 保留 | 本地规则引擎与 32 条知识库不动；仅在需要时适配返回结构 | 0~5 行 | T-P8-02 |
| `js/admin.js` | 修改 | 登录改学号/密码 + 角色校验；六视图 async；操作后重拉；移除默认密码提示 | 约 60 行 | T-P6-06 |
| `js/migration.js` | 新建 | 旧库检测、备份快照、导入结果、重试/跳过、完成标记 | 约 150 行 | T-P7-02 |
| `js/upload.js` | 新建 | Canvas 压缩 WebP、调用 `/api/uploads`、返回 URL | 约 80 行 | T-P8-04 |
| `js/pages/auth.js` | 修改 | `doLogin/doRegister` 改 `async/await`；移除演示账号一键登录与密码预填；保留 `after_login` 回跳 | 约 10 行 | T-P0-20 |
| `js/pages/forum.js` | 修改 | `list/detail` async；写操作 `await`；计数改 `likeCount/collectCount`；`likedByMe/collectedByMe`；`_report` 走 `S.Report.create`；分页加载更多 | 约 25 行 | T-P1-03、T-P2-07 |
| `js/pages/commission.js` | 修改 | `list/detail` async；`_submit/_bid/_accept/_st/_cancel/_sendMsg/_collect/_report/_review` async；详情用服务端裁剪的 `bids/messages/reviews`；`_report` 移除 `Store.insert` | 约 35 行 | T-P1-04、T-P3-09 |
| `js/pages/goods.js` | 修改 | `list/detail` async；`_submit/_want/_pay/_collect/_report/_off/_on/_edit/_acceptWant/_rejectWant` async；`_acceptWant` 用返回的 `goodsId`；收藏用 `collectedByMe` | 约 30 行 | T-P1-05、T-P4-06 |
| `js/pages/mine.js` | 修改 | 七个 Tab 改对应 me 子资源；资料/实名/关注/钱包/通知 async；移除普通用户 `Store.reset()` 演示重置；`_admin` 保留 | 约 45 行 | T-P1-06、T-P3-09、T-P5-03、T-P5-04 |

**明确不改的部分**：路由路径与 hash 规则、五页与后台的 HTML 骨架、卡片/标签/状态标签类名、胶囊筛选条、AI 面板结构、后台侧栏与表格结构、`U.*` 工具函数签名、`css` 现有变量与主色。

**页面改动验收方式（每个文件改完即查）**：

1. 打开对应页面，控制台无 `ReferenceError/TypeError`，无未捕获 Promise。
2. 375×667 视口无横向滚动；底部 TabBar 与 AI 悬浮球位置不变。
3. 页面主流程与改造前一致（列表可浏览、按钮可点击、弹窗样式不变）。
4. `git diff --stat` 单文件改动行数不超过上表估计的 1.5 倍；超出需说明原因。

---

## 13. 需求覆盖矩阵

### 13.1 业务需求域覆盖

| 需求域 | 条目数 | 覆盖阶段 | 主要任务 | 验收关卡 |
|---|---|---|---|---|
| 部署与运行 REQ-DEP-01~13 | 13 | P0、P9 | T-P0-14/15/19、T-P9-02/06/07 | M1、M6 |
| 鉴权与账号 REQ-AUTH-01~16 | 16 | P0 | T-P0-08~12/17/18/20、T-P9-01 | P0 关卡 |
| 用户与社交 REQ-USER-01~09 | 9 | P3、P5 | T-P5-01/02/03、T-P3-06 | P5 关卡 |
| 论坛 REQ-POST-01~14 | 14 | P1、P2 | T-P1-01/03/07、T-P2-01~07 | P1/P2 关卡 |
| 委托 REQ-COMM-01~15 | 15 | P3 | T-P3-01~09 | P3 关卡 |
| 闲置 REQ-GOODS-01~14 | 14 | P4 | T-P4-01~07 | P4 关卡 |
| 通知 REQ-NOTI-01~08 | 8 | P2、P5 | T-P2-04/05、T-P5-04/05 | P2/P5 关卡 |
| 钱包与流水 REQ-WALLET-01~06 | 6 | P3、P4 | T-P0-07、T-P3-05/07、T-P4-03 | P3/P4 关卡 |
| 全局搜索 REQ-SEARCH-01~05 | 5 | P1 | T-P1-01/02/06 | P1 关卡 |
| 后台管理 REQ-ADMIN-01~13 | 13 | P6 | T-P6-01~06 | P6 关卡 |
| AI 助手 REQ-AI-01~05 | 5 | P8 | T-P8-01/02 | P8 关卡 |
| 迁移与降级 REQ-MIG-01~10 | 10 | P7 | T-P7-01~05 | P7 关卡 |
| 非功能 REQ-NFR-01~24 | 24 | P0、P9 | T-P0-05/08、T-P9-01~05 | M6 关卡 |
| **合计** | **152** | P0~P9 | 79 个任务 | 10 个阶段关卡 |

### 13.2 接口契约覆盖

| 接口组 | 编号 | 实现任务 | 验证方式 |
|---|---|---|---|
| 鉴权 | API-01~04 | T-P0-10/11/12 | curl + 登录页 |
| 用户与社交 | API-05~10 | T-P5-01/02 | 「我的」页面 + curl |
| 论坛 | API-11~19 | T-P1-01/03、T-P2-01/02/03 | 论坛全流程 |
| 委托 | API-20~28 | T-P3-01~07 | 委托全流程 + 并发脚本 |
| 闲置 | API-29~37 | T-P1-05、T-P4-01~04 | 闲置全流程 + 并发脚本 |
| 通知 | API-38~41 | T-P2-05、T-P5-04 | 未读轮询 + 已读 |
| 钱包 | API-42~43 | T-P3-07 | 钱包页 |
| 搜索 | API-44 | T-P1-01/06 | 搜索页 |
| 管理端 | API-45~56 | T-P6-01~05 | 后台六视图 + 403 |
| 可选能力 | API-57~60 | T-P8-01~04、T-P0-09 | AI 面板 + 上传 |

> 说明：接口路径在生产可由 `api.js` 映射到 PostgREST/Functions；契约语义与 `spec.md` 表保持一致，不新增接口编号。

---

## 14. 全局风险与回退（对应 design 2.10）

| 风险 | 防护任务 | 触发信号 | 回退动作 |
|---|---|---|---|
| R-01 RLS 误配越权 | T-P0-05、T-P9-01 | 渗透用例返回他人数据 | 撤销权限、关闭写、修复策略后重跑用例 |
| R-02 XSS 窃取令牌 | T-P0-15、T-P9-01 | 未转义内容、可疑脚本 | 全量 `U.esc`、CSP、短 TTL、异常登录告警 |
| R-03 Supabase 国内访问不稳 | T-P0-19、T-P7-03、T-P9-02 | 首屏超时、健康检查失败 | 只读降级；可选 Worker/国内云备选 |
| R-04 CORS 限制不彻底 | T-P0-08、T-P9-02 | 非白名单 Origin 仍可读 | 写全走 Edge；严格验收时上 Worker |
| R-05 同步改异步回归 | T-P0-18、T-P1-08 | 页面空白、Promise 未捕获 | 该页回退旧分支；`git revert` |
| R-06 迁移重复/脏数据 | T-P7-01/02/05 | 条数翻倍、归属错误 | 按 `migration_runs` 删批次；重置完成标记 |
| R-07 并发选定/支付超卖 | T-P0-07、T-P3-03/05、T-P4-03 | 409 增多、余额不一致 | 固定锁顺序、短事务、唯一约束、对账 |
| R-08 管理员账号丢失 | T-P0-13 | 无法进入后台 | 重置脚本恢复；写审计 |
| R-09 种子污染生产 | T-P0-02、T-P5-03 | 生产出现演示数据 | 生产关闭种子；管理员清除 |
| R-10 免费额度/成本超限 | T-P7-03、T-P8、T-P9-05 | 配额告警、函数限流 | 关闭 AI/上传；降轮询；预算告警 |
| R-11 平台绑定 | T-P1-01、T-P7-01 | 需迁国内云 | 保持 REST/RPC 语义；标准 PostgreSQL 可迁 |
| R-12 图片滥用 | T-P8-03/04 | 存储暴涨、异常 MIME | 5MB/MIME 白名单；关闭 upload |
| R-13 通知风暴 | T-P2-04 | 通知表暴涨 | 5 分钟合并；outbox；90 天清理 |
| R-14 时区/毫秒错误 | T-P0-15、T-P1-08、T-P3-09 | 截止时间显示错误 | 统一 UTC；适配层转毫秒；边界测试 |
| R-15 缓存陈旧 | T-P0-15/16、T-P7-04 | 操作后页面不更新 | 写后失效；版本号；TTL；手动刷新 |
| R-16 合规/隐私 | T-P5-01、T-P9-07 | 完整手机号/学号泄露 | 脱敏视图；隐私说明；删除入口；保留期 |

---

## 15. 上线 Go/No-Go 清单

| 检查项 | Go 条件 | 证据 | 负责人 |
|---|---|---|---|
| RLS 渗透 | 用户 A 无法读写 B 的私有资源；匿名帖无作者泄露 | `scripts/test-rls.mjs` 输出 | 待指定 |
| 认证 | 注册/登录/刷新/登出/锁定/禁言全部通过 | `docs/test/rls-cases.md` + 页面记录 | 待指定 |
| 资金 | 并发选定与并发支付仅一笔成功；重复结算不重复打款 | `scripts/test-concurrency.mjs` 输出 | 待指定 |
| 迁移 | 两次导入幂等；失败可重试；本地快照保留 | `docs/test/p7-checklist.md` | 待指定 |
| 降级 | 断网/健康检查失败时只读且提示明确 | `docs/test/p7-checklist.md` | 待指定 |
| CORS | 非白名单 Origin 预检失败；白名单正常 | curl 记录 | 待指定 |
| 性能 | 列表 P95≤800ms、详情≤500ms、写≤1000ms（演示负载） | `docs/test/load-report.md` | 待指定 |
| 备份 | 最近 24h 内有成功备份；恢复演练通过 | `docs/ops/backup-restore.md` | 待指定 |
| 视觉 | 四页 375px 无横向滚动；白卡/胶囊/主色不变 | 截图对比 | 待指定 |
| 文档 | 隐私说明、管理员手册、回滚手册就绪 | 文档链接 | 待指定 |

> Go 条件全部满足才可发布 prod；任一 No-Go 必须登记整改责任人与期限，并由项目负责人书面确认。

---

## 16. 任务统计与执行看板

### 16.1 任务统计

| 阶段 | 任务数 | 任务范围 | 工作量档位 | 里程碑 |
|---|---|---|---|---|
| P0 基础设施 | 20 | T-P0-01 ~ T-P0-20 | S~L（约 8~12 人日） | M1 |
| P1 只读浏览 | 8 | T-P1-01 ~ T-P1-08 | S~L（约 3~4 人日） | M1 |
| P2 论坛写入 | 7 | T-P2-01 ~ T-P2-07 | S~L（约 3~4 人日） | M2 |
| P3 委托与钱包 | 9 | T-P3-01 ~ T-P3-09 | M~L（约 6~8 人日） | M3 |
| P4 闲置与支付 | 7 | T-P4-01 ~ T-P4-07 | S~L（约 4~5 人日） | M4 |
| P5 我的与通知 | 6 | T-P5-01 ~ T-P5-06 | M~L（约 3~4 人日） | M4 |
| P6 管理后台 | 6 | T-P6-01 ~ T-P6-06 | M~L（约 4~5 人日） | M5 |
| P7 迁移与降级 | 5 | T-P7-01 ~ T-P7-05 | M~L（约 3~4 人日） | M6 |
| P8 AI 与上传 | 4 | T-P8-01 ~ T-P8-04 | M~L（约 2~3 人日） | M6 |
| P9 加固与上线 | 7 | T-P9-01 ~ T-P9-07 | M~L（约 4~6 人日） | M6 |
| **合计** | **79** | — | **约 40~55 人日** | **M1~M6** |

### 16.2 最先执行的 5 个任务

| 顺序 | 任务 | 执行者 | 为什么先做 | 完成即得到 |
|---|---|---|---|---|
| 1 | **U-01 创建 dev Supabase 项目** | 用户 | 所有 SQL/Edge/联调都依赖项目 URL 与 anon key；无项目无法验证任何后端任务 | `campushub-dev` 项目、Project URL、anon key |
| 2 | **T-P0-14 新建 `js/config.js`** | 实施代理（可与 U-01 并行） | 纯前端文件，不依赖后端；确定 apiBase/anon key 注入方式，是 api.js 的前置 | 环境配置注入、灰度开关、降级判定入口 |
| 3 | **T-P0-01 迁移目录、扩展与枚举** | 实施代理 | 所有建表/函数的基础；先定义枚举可避免后续字段返工 | 可重复执行的扩展/枚举/公共函数 |
| 4 | **T-P0-02 核心账号表** | 实施代理 | 认证、钱包、会话、幂等键的基础表；决定 Auth 与资料如何关联 | `profiles/wallets/sessions/...` 10 张表 |
| 5 | **T-P0-03 业务领域表** | 实施代理 | 论坛/委托/闲置/通知/流水的数据结构；后续所有 RPC 的依赖 | 26 张业务表与字段映射 |

> 紧随其后：T-P0-04（约束/索引/触发器）→ T-P0-05（RLS）→ T-P0-08~12（Edge 认证）→ T-P0-15/16/17（前端底座）。T-P0-04 未完成前不要开始任何写接口，避免约束缺失导致脏数据。

### 16.3 每日执行建议（可直接照做）

1. **每天开始**：先看当前阶段验证关卡，确认前置任务已勾选；未完成的前置先补齐，不跳阶段。
2. **每个任务**：先建/改 SQL 或函数 → 在 Supabase SQL Editor 执行 → 用 curl/页面验收 → 勾选任务并记录证据。
3. **每天结束**：跑一次当前阶段的关键回归（登录、列表、对应业务链路），确认没有把已完成功能改坏。
4. **阶段结束**：按「验证关卡」逐条打勾，全部通过再进入下一阶段；未通过按「失败回退动作」处理，不带病进入下一里程碑。
5. **每次发布**：更新 `config.js` 的 `version` 查询串；推送 `main` 前确认 `git diff` 不含 secret；发布后 5 分钟内跑冒烟 5 步（健康检查、登录、列表、发帖、后台）。

---

**文档结束**。本文件仅用于任务规划与验收，不包含实现代码；编码由后续实施任务按本清单执行。