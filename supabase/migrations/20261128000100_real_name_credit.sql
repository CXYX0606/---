-- 20261128000100_real_name_credit.sql
-- 实名制信息管理 + 账号信用度：扩展 profiles 表、新增 credit_rules/credit_logs 表、扩展 commissions/reports

-- ===== 1. profiles 表扩展：昵称 + 实名信息 =====
alter table profiles
  add column if not exists nickname text default '',
  add column if not exists id_card_type text default '',
  add column if not exists id_card_no text default '',  -- 加密存储（应用层加密）
  add column if not exists real_name_status text default '未提交' check (real_name_status in ('未提交','待审核','已通过','已驳回')),
  add column if not exists real_name_submit_at timestamptz,
  add column if not exists real_name_audit_at timestamptz,
  add column if not exists real_name_auditor uuid,
  add column if not exists real_name_reject_reason text default '',
  add column if not exists nickname_updated_at timestamptz;

-- 存量用户填充默认值
update profiles set nickname = name where nickname = '' or nickname is null;
update profiles set real_name_status = case when verified then '已通过' else '未提交' end where real_name_status is null or real_name_status = '';

-- ===== 2. credit_rules 表（信用规则配置，可扩展） =====
create table if not exists credit_rules (
  code text primary key,
  name text not null,
  deduct integer not null default 0,
  enabled boolean not null default true,
  created_at timestamptz default now()
);

insert into credit_rules (code, name, deduct, enabled) values
  ('TRADE_CANCEL', '交易过程中无故取消交易', 5, true),
  ('REPORT_VERIFIED', '论坛打广告/辱骂他人，经举报并核实', 10, true)
on conflict (code) do nothing;

-- ===== 3. credit_logs 表（信用分流水，幂等） =====
create table if not exists credit_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  delta integer not null,
  before_val integer not null,
  after_val integer not null,
  rule_code text not null,
  ref_id text,
  reason text default '',
  operator text,  -- 'system' 或管理员 user_id
  ts timestamptz default now(),
  idempotent_key text not null,
  unique (idempotent_key)  -- 幂等：同一规则+同一业务+同一用户只扣一次
);

create index if not exists idx_credit_logs_user on credit_logs(user_id);
create index if not exists idx_credit_logs_rule on credit_logs(rule_code);

-- ===== 4. commissions 表扩展：取消原因/责任方/已扣分 =====
alter table commissions
  add column if not exists cancel_reason text default '',
  add column if not exists cancel_by uuid,
  add column if not exists cancel_penalized boolean default false;

-- ===== 5. reports 表扩展：核实状态/核实说明/已扣分 =====
alter table reports
  add column if not exists verify_status text default '待审核' check (verify_status in ('待审核','核实通过','驳回')),
  add column if not exists verify_reason text default '',
  add column if not exists penalized boolean default false;

-- 存量举报填充默认值
update reports set verify_status = case when status = '已处理' then '核实通过' else '待审核' end
  where verify_status is null or verify_status = '';

-- ===== 6. RLS 策略 =====
-- credit_rules：所有人可读（配置公开）
alter table credit_rules enable row level security;
create policy "credit_rules_read" on credit_rules for select using (true);

-- credit_logs：本人可读自己的流水，管理员可读全部
alter table credit_logs enable row level security;
create policy "credit_logs_self_read" on credit_logs for select
  using (auth.uid() = user_id or exists (select 1 from profiles p where p.id = auth.uid() and p.role = 'admin'));

-- profiles 实名字段：只有本人和管理员可读完整信息
-- 注意：id_card_no 对非本人/非管理员不可见（应用层做字段白名单 + 脱敏）
create policy "profiles_realname_self" on profiles for select
  using (auth.uid() = id or exists (select 1 from profiles p where p.id = auth.uid() and p.role = 'admin'));

-- ===== 回滚脚本 =====
-- alter table profiles drop column if exists nickname, drop column if exists id_card_type,
--   drop column if exists id_card_no, drop column if exists real_name_status,
--   drop column if exists real_name_submit_at, drop column if exists real_name_audit_at,
--   drop column if exists real_name_auditor, drop column if exists real_name_reject_reason,
--   drop column if exists nickname_updated_at;
-- drop table if exists credit_logs;
-- drop table if exists credit_rules;
-- alter table commissions drop column if exists cancel_reason, drop column if exists cancel_by, drop column if exists cancel_penalized;
-- alter table reports drop column if exists verify_status, drop column if exists verify_reason, drop column if exists penalized;