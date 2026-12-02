-- 20261128000200_credit_rules_extend.sql
-- 信用规则完善：扩充规则（含正向激励）、新增 credit_config 配置表、credit_rules 增加 delta/scene/desc 列
-- 向后兼容：保留 deduct 列，新增 delta 列（delta<0 扣分，delta>0 加分），视图层优先读 delta

-- ===== 1. credit_rules 表扩展列 =====
alter table credit_rules
  add column if not exists delta integer not null default 0,   -- 变动值（负扣正加），与 deduct 并存
  add column if not exists scene text default '其他',
  add column if not exists description text default '';

-- 把旧 deduct 同步到 delta（仅当 delta 为默认 0 且 deduct>0 时）
update credit_rules set delta = -deduct where delta = 0 and deduct > 0;

-- ===== 2. 扩充信用规则种子（含正向激励） =====
insert into credit_rules (code, name, deduct, delta, enabled, scene, description) values
  -- 负向
  ('ORDER_TIMEOUT',    '接单后超时未完成',               8,  -8,  true, '委托', '进入进行中后超过约定时长未交付'),
  ('NO_REVIEW',        '交易完成长期未评价',             2,  -2,  true, '委托', '订单完成后 7 日内未评价对方'),
  ('FAKE_GOODS',       '发布虚假/欺诈闲置商品',          12, -12, true, '闲置', '商品被举报核实为虚假或欺诈'),
  ('REFUND_FRAUD',     '恶意申请退款',                   6,  -6,  true, '闲置', '多次无正当理由申请退款'),
  ('REAL_NAME_FAKE',   '实名认证信息造假',               15, -15, true, '实名', '实名审核发现证件造假，驳回并扣分'),
  -- 正向
  ('GOOD_REVIEW',      '交易获得好评（≥4星）',           0,  +1,  true, '委托', '每次好评自动 +1，上限 100'),
  ('ORDER_DONE',       '按时完成委托订单',               0,  +2,  true, '委托', '订单正常进入已完成状态'),
  ('CONTINUOUS_GOOD',  '连续 3 次好评守信奖励',          0,  +3,  true, '委托', '累计连续 3 次好评触发一次额外奖励'),
  -- 论坛内容质量类
  ('POST_FEATURED',    '优质帖子被加精',                 0,  +3,  true, '论坛', '帖子被管理员加精，鼓励优质内容'),
  ('POST_DELETED',     '帖子被管理员删除',               3,  -3,  true, '论坛', '帖子因违规/低质被管理员删除'),
  ('AD_SPAM',          '频繁发布广告',                   8,  -8,  true, '论坛', '多次发布广告帖，经核实扣分'),
  -- 闲置交易类
  ('GOODS_SHIPPED',    '闲置按时发货',                   0,  +1,  true, '闲置', '闲置商品按时发货并完成交易'),
  ('PRICE_FRAUD',      '闲置恶意抬价/虚假标价',          4,  -4,  true, '闲置', '商品价格异常或恶意抬价，经核实扣分'),
  ('BUYER_NO_CONFIRM', '买家收货后长期不确认',           2,  -2,  true, '闲置', '闲置成交后超过 7 日未确认收货'),
  -- 申诉恢复类
  ('APPEAL_SUCCESS',   '申诉成功恢复信用',               0,  +5,  true, '申诉', '用户申诉经管理员核实通过，恢复信用'),
  ('NO_VIOLATION_30D', '连续 30 天无违规自动恢复',       0,  +5,  true, '申诉', '30 天内无任何扣分记录，自动恢复 +5')
on conflict (code) do update set
  delta = excluded.delta,
  scene = excluded.scene,
  description = excluded.description;

-- ===== 3. credit_config 表（单行配置，阈值与门槛） =====
create table if not exists credit_config (
  id smallint primary key default 1 check (id = 1),
  initial integer not null default 100,
  min_val integer not null default 0,
  max_val integer not null default 100,
  excellent integer not null default 85,    -- 优秀阈值
  good integer not null default 60,         -- 良好阈值
  warn_threshold integer not null default 60,  -- 预警门槛
  low_threshold integer not null default 40,   -- 受限门槛（低于此分禁止发布/接单）
  recover_streak integer not null default 3,   -- 连续好评次数触发奖励
  no_review_days integer not null default 7,   -- 未评价触发天数
  updated_at timestamptz default now()
);

insert into credit_config (id) values (1) on conflict (id) do nothing;

-- 约束：良好 < 优秀，受限 < 预警，min < max
alter table credit_config
  add constraint chk_credit_thresholds check (good < excellent and low_threshold < warn_threshold and min_val < max_val);

-- ===== 4. credit_logs 放宽 rule_code（允许 MANUAL_SET） =====
-- 原 rule_code 为 text 无约束，无需改动；MANUAL_SET 由应用层写入

-- ===== 5. RLS：credit_config 所有人可读，仅管理员可写 =====
alter table credit_config enable row level security;
create policy "credit_config_read" on credit_config for select using (true);
-- 写策略：仅管理员（通过 service_role 或应用层 Edge Function 写入）

-- ===== 6. 触发器：信用分变动时自动夹逼到 [min_val, max_val] =====
-- 已在应用层 Credit.apply 中处理夹逼，此处不重复，避免双重夹逼

-- ===== 回滚脚本 =====
-- drop table if exists credit_config;
-- alter table credit_rules drop column if exists delta, drop column if exists scene, drop column if exists description;
-- delete from credit_rules where code in ('ORDER_TIMEOUT','NO_REVIEW','FAKE_GOODS','REFUND_FRAUD','REAL_NAME_FAKE','GOOD_REVIEW','ORDER_DONE','CONTINUOUS_GOOD');