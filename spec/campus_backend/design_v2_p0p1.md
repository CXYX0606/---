> 历史设计文档：项目已从 Supabase 迁移至 CloudBase PostgreSQL（30 张表 + auth_users），前端鉴权与数据访问统一走 txc-backend。文中 Supabase 相关内容仅作历史记录，不再代表当前实现。

# 校园帮 CampusHub · P0+P1 迭代技术设计（design_v2_p0p1.md）

| 项目 | 内容 |
|---|---|
| 文档编号 | DESIGN-CAMPUS-BACKEND-002 |
| 文档版本 | v2.0 |
| 生成日期 | 2026-12-02 |
| 上游依据 | `spec/campus_backend/spec_v2_p0p1.md`（42 条需求 + 7 约束 + 5 决策点已锁定） |
| 基线代码 | `supabase/migrations/20261127000*.sql` + `20261128000100_real_name_credit.sql` + `js/` |
| 锁定决策 | D-IT2-PAY=双通道(微信+支付宝) / D-IT2-SMS=Supabase Auth SMS / D-IT2-IM=Supabase Realtime / D-IT2-REVIEW-MOD=敏感词+抽查 / D-IT2-HIST-RETAIN=500 |

---

## 一、表结构变更（新增迁移 20261202 系列）

### 1.1 profiles 扩展：资料隐私配置（需求 1、7）

```sql
-- 20261202000100_profile_privacy.sql
alter table profiles
  add column if not exists phone_visible   text not null default 'public'  check (phone_visible   in ('public','friends','private')),
  add column if not exists id_visible      text not null default 'friends' check (id_visible      in ('public','friends','private')),
  add column if not exists name_visible    text not null default 'public'  check (name_visible    in ('public','friends','private')),
  add column if not exists realname_visible text not null default 'private' check (realname_visible in ('public','friends','private')),
  add column if not exists bio_visible     text not null default 'public'  check (bio_visible     in ('public','friends','private'));
-- bio 字段已存在于 002；nickname/avatar 已存在于 28000100
```

### 1.2 交易流水扩展 + 支付订单表（需求 4，C-01）

```sql
-- 20261202000200_payment_tables.sql
-- 1) transactions 扩展：外部渠道字段
alter table transactions
  add column if not exists channel          text,          -- 'wechat' | 'alipay' | null(旧平台内)
  add column if not exists external_order_no text,         -- 外部渠道订单号
  add column if not exists pay_status       text not null default 'success' check (pay_status in ('pending','success','failed','refunded')),
  add column if not exists refund_no        text;

-- 2) wallets 表语义变更：余额/冻结不再用于平台内支付，保留为「支付账户绑定 + 历史余额快照」
--    不删除表（避免数据迁移），但前端不再读写 balance/frozen；新写入置 0
--    wallet_apply/wallet_freeze/wallet_unfreeze/wallet_transfer 函数保留但不再由新支付流程调用

-- 3) 新增支付订单表（外部渠道预付单）
create table if not exists payment_orders (
  id uuid primary key default gen_random_uuid(),
  order_no text not null unique,                       -- 平台订单号（与 commissions/goods order_no 关联）
  biz_type text not null check (biz_type in ('commission','goods')),
  biz_id uuid not null,
  payer_id uuid not null references profiles(id) on delete restrict,
  payee_id uuid not null references profiles(id) on delete restrict,
  amount numeric(12,2) not null check (amount > 0),
  channel text not null check (channel in ('wechat','alipay')),
  external_order_no text,                              -- 渠道返回的预付单号
  status text not null default 'pending' check (status in ('pending','paid','failed','refunded','closed')),
  paid_at timestamptz,
  refund_no text,
  refunded_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_payment_orders_payer on payment_orders(payer_id);
create index if not exists idx_payment_orders_biz on payment_orders(biz_type, biz_id);
create unique index if not exists uq_payment_orders_external on payment_orders(channel, external_order_no) where external_order_no is not null;
```

### 1.3 验证码表（需求 5，C-03）

```sql
-- 20261202000300_sms_codes.sql
create table if not exists sms_codes (
  id uuid primary key default gen_random_uuid(),
  phone text not null,
  code_hash text not null,                             -- bcrypt/sha256 哈希，明文不落库
  purpose text not null check (purpose in ('login','verify','register')),
  expires_at timestamptz not null,
  consumed boolean not null default false,
  fail_count int not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists idx_sms_codes_phone on sms_codes(phone, purpose);
-- 限流：60s/号、10次/日 由 Edge Function 查表判定；锁号 15 分钟由 fail_count>=5 触发
```

> Supabase Auth SMS 作为主通道（D-IT2-SMS）；本表用于二次校验与限流审计，Auth 自带 OTP 可直接复用其 `auth.users` + `rate_limits`。

### 1.4 浏览历史表（需求 8）

```sql
-- 20261202000400_view_history.sql
create table if not exists view_history (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  target_type text not null check (target_type in ('post','commission','goods')),
  target_id uuid not null,
  viewed_at timestamptz not null default now(),
  unique (user_id, target_type, target_id)             -- 去重：同一对象只留最新一条
);
create index if not exists idx_view_history_user on view_history(user_id, viewed_at desc);
-- 超过 500 条自动清理：触发器或写入时删除最早
create or replace function fn_trim_view_history() returns trigger language plpgsql as $$
begin
  delete from view_history where user_id = new.user_id and id not in (
    select id from view_history where user_id = new.user_id order by viewed_at desc limit 500
  );
  return new;
end; $$;
create trigger trg_trim_view_history after insert on view_history
  for each row execute function fn_trim_view_history();
-- RLS：仅本人可读可删
alter table view_history enable row level security;
create policy "vh_self" on view_history for all using (auth.uid() = user_id);
```

### 1.5 IM 会话与消息表（需求 10，C-02）

```sql
-- 20261202000500_im_tables.sql
create table if not exists conversations (
  id uuid primary key default gen_random_uuid(),
  user_a uuid not null references profiles(id) on delete cascade,
  user_b uuid not null references profiles(id) on delete cascade,
  last_message_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  constraint conv_pair_chk check (user_a < user_b),    -- 归一化：a<b 避免重复会话
  unique (user_a, user_b)
);
create index if not exists idx_conv_a on conversations(user_a, last_message_at desc);
create index if not exists idx_conv_b on conversations(user_b, last_message_at desc);

create table if not exists im_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references conversations(id) on delete cascade,
  sender_id uuid not null references profiles(id) on delete cascade,
  content text not null check (length(content) between 1 and 1000),
  read_by_receiver boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists idx_im_msg_conv on im_messages(conversation_id, created_at desc);
-- RLS：会话成员可读写
alter table conversations enable row level security;
create policy "conv_member" on conversations for all
  using (auth.uid() = user_a or auth.uid() = user_b);
alter table im_messages enable row level security;
create policy "im_msg_member" on im_messages for select
  using (exists (select 1 from conversations c where c.id = conversation_id and (c.user_a = auth.uid() or c.user_b = auth.uid())));
create policy "im_msg_send" on im_messages for insert
  with check (sender_id = auth.uid() and exists (select 1 from conversations c where c.id = conversation_id and (c.user_a = auth.uid() or c.user_b = auth.uid())));
```

> Realtime 订阅 `im_messages` 表的 INSERT 事件（D-IT2-IM），前端 `supabase.channel().on('postgres_changes')` 监听。

### 1.6 评价表扩展（需求 9）

```sql
-- 20261202000600_review_extend.sql
-- reviews 表现有 commission_id + from_user + to_user；扩展支持闲置
alter table reviews
  add column if not exists target_type text not null default 'commission' check (target_type in ('commission','goods')),
  add column if not exists target_id uuid;
-- 将存量数据回填 target_id
update reviews set target_type = 'commission', target_id = commission_id where target_id is null;
-- 唯一约束：同一评价人 + 同一目标只一条
create unique index if not exists uq_review_one on reviews(target_type, target_id, from_user);
-- 敏感词拦截：Edge Function 提交前校验，命中则 status='pending_audit'
alter table reviews add column if not exists audit_status text not null default 'approved' check (audit_status in ('approved','pending_audit','rejected'));
```

---

## 二、API 契约（新增 / 变更）

### 2.1 变更接口

| 编号 | 方法 · 路径 | 变更说明 |
|---|---|---|
| API-06 变更 | `PATCH /api/users/me` | 修复头像/昵称不生效 BUG；白名单字段含 `avatar`/`nickname`/`bio`；服务端强制写入并返回最新值 |
| API-42 废止 | ~~`GET /api/wallet/me`~~ | 废止，前端不再调用 |
| API-43 变更 | `GET /api/transactions/me` | 原 `/api/wallet/me/transactions` 改名；返回分页流水，含 `channel`/`external_order_no`/`pay_status` |

### 2.2 新增接口

| 编号 | 方法 · 路径 | 说明 | 权限 |
|---|---|---|---|
| API-IT2-01 | `PATCH /api/users/me/privacy` | 设置字段可见性（phone/id/name/realname/bio） | 登录 |
| API-IT2-02 | `POST /api/auth/sms/send` | 发送验证码 `{phone, purpose}`；60s 限流 | 公开 |
| API-IT2-03 | `POST /api/auth/sms/login` | 手机号+验证码登录/自动注册 `{phone, code}` | 公开 |
| API-IT2-04 | `POST /api/auth/sms/verify` | 敏感操作二次校验 `{phone, code}` | 登录 |
| API-IT2-05 | `POST /api/pay/create` | 创建外部支付预付单 `{bizType, bizId, channel}` | 登录+实名 |
| API-IT2-06 | `POST /api/pay/callback` | 渠道异步回调（验签+幂等） | 渠道 |
| API-IT2-07 | `POST /api/pay/refund` | 发起退款 `{orderNo}` | 登录 |
| API-IT2-08 | `GET /api/history` | 浏览历史列表 `{type?, page, pageSize}` | 登录 |
| API-IT2-09 | `DELETE /api/history/{id}` | 单条删除 | 登录 |
| API-IT2-10 | `DELETE /api/history` | 清空本人历史 | 登录 |
| API-IT2-11 | `POST /api/goods/{id}/reviews` | 闲置评价 `{score, content}` | 登录+已完成 |
| API-IT2-12 | `GET /api/goods/{id}/reviews` | 闲置评价列表 | 公开 |
| API-IT2-13 | `POST /api/im/conversations` | 创建/复用会话 `{peerId}` | 登录 |
| API-IT2-14 | `GET /api/im/conversations` | 会话列表（含未读数、最新消息） | 登录 |
| API-IT2-15 | `GET /api/im/conversations/{id}/messages` | 历史消息分页 | 会话成员 |
| API-IT2-16 | `POST /api/im/conversations/{id}/messages` | 发送消息 `{content}` | 会话成员+未禁言 |

### 2.3 统一响应与错误码（CON-05）

```
成功：{ "code": 0, "data": ... }
失败：{ "code": <int>, "message": "<中文>", "requestId": "<uuid>" }
401 未登录 / 403 无权限或禁言 / 404 不存在 / 409 冲突(重复评价/重复会话) / 429 限流(验证码) / 5xx 服务端
```

---

## 三、前端模块划分

### 3.1 新增/修改文件

| 文件 | 动作 | 职责 |
|---|---|---|
| `js/pages/mine.js` | 修改 | 删除「我的钱包」「钱包余额」入口，改「交易记录」入口；加「浏览历史」「联系卖家」入口；修复头像/昵称修改；加个性签名编辑；加隐私配置入口 |
| `js/pages/transactions.js` | 新增 | 交易记录页：分页流水列表，展示渠道/金额/状态/时间 |
| `js/pages/history.js` | 新增 | 浏览历史页：列表 + 类型筛选 + 单删 + 清空 |
| `js/pages/chat.js` | 新增 | IM 会话列表 + 会话详情（消息流 + 输入框 + Realtime 订阅） |
| `js/pages/auth.js` | 修改 | 新增手机号+验证码登录 tab；敏感操作二次校验弹窗 |
| `js/pages/goods.js` | 修改 | 「联系卖家」按钮跳转会话；详情页展示卖家评价 |
| `js/pages/commission.js` | 修改 | 「联系发布人」按钮跳转会话 |
| `js/service.js` | 修改 | 新增 `S.Pay.*`/`S.Sms.*`/`S.History.*`/`S.IM.*`/`S.Review.goods*`；移除 `S.Wallet.*` 调用 |
| `js/api.js` | 修改 | 新增上述接口的客户端方法 |
| `js/components.js` | 修改 | 图片选择器修复（accept 放宽 + 多源）；输入兼容组件 |
| `css/style.css` | 修改 | 输入框 `line-height`/`font-size` 兼容修复；新页样式遵循 CON-01 |
| `supabase/migrations/20261202*.sql` | 新增 | 6 个迁移文件（见第一节） |
| `supabase/functions/pay-create/` | 新增 | Edge Function：创建预付单，调用微信/支付宝预下单 |
| `supabase/functions/pay-callback/` | 新增 | Edge Function：回调验签+幂等+写流水 |
| `supabase/functions/sms-send/` | 新增 | Edge Function：验证码发送+限流（或直接用 Supabase Auth SMS） |

### 3.2 关键前端逻辑

**图片上传修复（需求 3）**：
```js
// js/components.js — 放宽 accept，支持图库/相机/文件
<input type="file" accept="image/*" multiple capture="environment">
// 移动端 accept="image/*" 即可拉起图库+相机；移除原先过严的 image/png,image/jpeg 限制
```

**输入兼容修复（需求 2）**：
```css
/* css/style.css — 安卓输入兼容 */
input, textarea {
  line-height: 1.5;          /* 避免 line-height:1 导致文字裁切 */
  font-size: 16px;           /* ≥16px 阻止 iOS 缩放，安卓也稳定 */
  -webkit-appearance: none;
  appearance: none;
}
```

**多端同步（需求 6，C-04）**：
- `js/store.js` 降级为只读缓存：写操作一律走 `js/api.js` → 云端；`store` 仅在断网时返回缓存并标注「离线模式」
- 移除 `store.save()` 对业务数据的写回；保留 `store.setSession()` 仅缓存登录态

**IM Realtime（需求 10）**：
```js
// js/pages/chat.js
const channel = supabase.channel(`conv:${convId}`)
  .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'im_messages', filter: `conversation_id=eq.${convId}` }, payload => appendMessage(payload.new))
  .subscribe();
```

**「我的」页入口调整（C-01）**：
```
原：我的钱包 → 钱包余额 / 交易流水
新：交易记录 → GET /api/transactions/me（分页流水）
```

**「我的钱包余额」组件删除清单**（C-01 细化）：

| 位置 | 内容 | 动作 |
|---|---|---|
| `js/pages/mine.js:25-28` | 首页 `wallet-mini` 卡片（「我的钱包余额」+余额数字+查看明细） | 删除整块 |
| `js/pages/mine.js:57` | grid-icon「💰 我的钱包」入口 | 删除 |
| `js/pages/mine.js:220-224` | `wallet()` 函数（钱包页：余额卡+收支明细） | 删除函数，路由改指 `transactions()` |
| `js/pages/mine.js:271` | return 中 `wallet` 导出 | 移除 |
| `js/app.js:109` | `Router.on('/mine/wallet', ...)` | 删除路由 |
| `css/pages.css:46-49` | `.wallet-card` / `.bal` 样式 | 删除 |
| `css/pages.css:102-104` | `.wallet-mini` / `.wm-bal` 样式 | 删除 |
| `js/service.js:434-438` | `Wallet` service（get/txs） | `get` 废止；`txs` 保留改读 `transactions` 表 |
| `js/api.js:329-339` | `current()` 中读取 `wallets` 表拼 `balance/frozen` | 删除该段，不再返回余额字段 |
| `js/pages/commission.js:144` | 「冻结你的演示余额」提示文案 | 改为「确认选定该接单人？」 |
| `js/pages/commission.js:146` | 「已冻结的演示金额将退回」提示文案 | 改为「确认取消该订单？」 |
| `js/service.js:280-283,316-317,322-323,406-413` | 委托/闲置中钱包余额扣减/冻结/结算逻辑 | 移除余额操作，保留 `transactions` 流水写入（金额来源改为外部支付） |

删除后「我的」页保留「我的信用分」mini 卡（`mine.js:29-31`），其下新增「交易记录」入口指 `/mine/transactions`。

---

## 四、风控与日志（CON-03、CON-06）

| 操作 | 日志表 | 字段 |
|---|---|---|
| 支付创建/回调/退款 | `audit_logs` | action=`pay_*`, detail 含 orderNo/channel/amount |
| 验证码发送/校验失败 | `audit_logs` | action=`sms_*`, detail 含 phone/purpose |
| 评价提交/审核 | `audit_logs` + `reviews.audit_status` | 敏感词命中 → pending_audit |
| 禁言/封号（既有） | `audit_logs` | 既有 |
| 隐私配置变更 | `audit_logs` | action=`privacy_update` |

后台管理页（`admin.html` / `js/admin.js`）新增视图：
- 交易记录看板（按渠道/状态/金额聚合）
- 支付订单管理（待支付/已支付/退款）
- 评价审核队列（pending_audit 列表 + 通过/驳回）
- IM 会话监控（仅管理员，不读消息内容，仅统计）

---

## 五、迁移与兼容

1. **钱包表不删**：`wallets` 表与 `wallet_*` 函数保留，避免破坏既有迁移；前端不再读写，新支付走 `payment_orders` + `transactions`。
2. **transactions 兼容**：新增字段 `channel`/`external_order_no`/`pay_status` 允许 null，旧流水默认 `pay_status='success'`、`channel=null`。
3. **reviews 兼容**：新增 `target_type`/`target_id`，存量回填为 `commission` + `commission_id`。
4. **profiles 隐私字段**：默认值保证存量用户对外行为不变（phone/name/bio=public，id=friends，realname=private）。
5. **localStorage**：保留 `campushub_db_v3` 键作只读降级，不再写回业务数据；`store.js` 改为缓存层。

---

## 六、交付边界

本文档止于技术设计（表结构、API、模块划分）。编码任务清单见后续 `tasks_v2_p0p1.md`。