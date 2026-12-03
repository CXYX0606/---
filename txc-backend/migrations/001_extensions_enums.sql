-- 001 扩展、枚举与公共函数（等价原 20261127000100）
-- 幂等：所有对象均以 if not exists / exception when duplicate_object 保护

create extension if not exists pgcrypto;
create extension if not exists pg_trgm;
create extension if not exists "uuid-ossp";

do $$ begin
  create type user_role as enum ('user', 'admin');
exception when duplicate_object then null; end $$;

do $$ begin
  create type commission_status as enum ('待接单', '已接单', '进行中', '待验收', '已完成', '已取消', '已过期');
exception when duplicate_object then null; end $$;

do $$ begin
  create type bid_status as enum ('待选', '选中', '未选中');
exception when duplicate_object then null; end $$;

do $$ begin
  create type goods_status as enum ('在售', '已预订', '已售出', '已下架');
exception when duplicate_object then null; end $$;

do $$ begin
  create type want_status as enum ('待处理', '已接受', '已拒绝');
exception when duplicate_object then null; end $$;

do $$ begin
  create type notification_type as enum (
    '点赞', '评论', '回复', '关注', '接单申请', '接单',
    '订单状态', '闲置预订', '闲置售出', '系统'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type transaction_type as enum ('委托结算', '委托退款', '闲置购买', '闲置收入');
exception when duplicate_object then null; end $$;

do $$ begin
  create type report_status as enum ('待处理', '已处理');
exception when duplicate_object then null; end $$;

do $$ begin
  create type target_type as enum ('post', 'comment', 'commission', 'goods', 'user');
exception when duplicate_object then null; end $$;

-- updated_at 自动维护
create or replace function set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- 毫秒时间戳
create or replace function now_ms()
returns bigint
language sql
stable
as $$
  select (extract(epoch from clock_timestamp()) * 1000)::bigint;
$$;

-- 手机号脱敏：13800001111 -> 138****1111
create or replace function mask_phone(p text)
returns text
language sql
immutable
as $$
  select case
    when p is null then null
    when length(p) < 7 then p
    else substr(p, 1, 3) || '****' || substr(p, 7)
  end;
$$;

-- 学号脱敏：20210001 -> 20****01
create or replace function mask_sid(s text)
returns text
language sql
immutable
as $$
  select case
    when s is null then null
    when length(s) < 4 then s
    else substr(s, 1, 2) || '****' || substr(s, length(s) - 1, 2)
  end;
$$;

-- 统一时间戳触发器工厂
create or replace function attach_updated_at(p_table text)
returns void
language plpgsql
as $$
begin
  if not exists (
    select 1 from pg_trigger
    where tgname = 'trg_' || p_table || '_updated_at'
  ) then
    execute format(
      'create trigger %I before update on %I for each row execute function set_updated_at()',
      'trg_' || p_table || '_updated_at', p_table
    );
  end if;
end;
$$;