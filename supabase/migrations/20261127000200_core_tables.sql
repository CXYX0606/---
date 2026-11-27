-- 002 核心账号与基础设施表

create table if not exists colleges (
  id text primary key,
  name text not null unique,
  icon text,
  sort_no int not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists profiles (
  id uuid primary key references auth.users(id) on delete restrict,
  name text not null,
  sid text not null unique,
  class_name text,
  phone text,
  college_id text references colleges(id),
  verified boolean not null default false,
  role user_role not null default 'user',
  banned boolean not null default false,
  banned_reason text,
  credit int not null default 80 check (credit between 0 and 100),
  bio text not null default '',
  avatar_url text,
  legacy_id text unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profiles_sid_chk check (sid = 'admin' or sid ~ '^[0-9]{8,12}$')
);

create table if not exists wallets (
  user_id uuid primary key references profiles(id) on delete restrict,
  balance numeric(12,2) not null default 0 check (balance >= 0),
  frozen numeric(12,2) not null default 0 check (frozen >= 0),
  version int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  refresh_token_hash text,
  expires_at timestamptz not null,
  revoked boolean not null default false,
  ip text,
  user_agent text,
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  constraint sessions_expires_chk check (expires_at > created_at)
);

create table if not exists login_attempts (
  id uuid primary key default gen_random_uuid(),
  user_key text not null,
  ip text not null default '',
  failed_count int not null default 0 check (failed_count >= 0),
  locked_until timestamptz,
  updated_at timestamptz not null default now(),
  unique (user_key, ip)
);

create table if not exists idempotency_keys (
  key text primary key,
  user_id uuid references profiles(id) on delete cascade,
  response jsonb,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '24 hours'
);

create table if not exists feature_flags (
  key text primary key,
  value jsonb not null default '{}'::jsonb,
  description text,
  updated_at timestamptz not null default now()
);

create table if not exists migration_runs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  migrate_id text not null,
  status text not null default 'pending'
    check (status in ('pending', 'running', 'completed', 'failed')),
  summary jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, migrate_id)
);

create table if not exists legacy_map (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  entity text not null,
  legacy_id text not null,
  new_id uuid not null,
  created_at timestamptz not null default now(),
  unique (user_id, entity, legacy_id)
);

create table if not exists notification_outbox (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  payload jsonb not null,
  status text not null default 'pending'
    check (status in ('pending', 'sent', 'failed')),
  retry_count int not null default 0 check (retry_count >= 0),
  next_retry_at timestamptz,
  created_at timestamptz not null default now()
);

-- 默认学院字典（幂等）
insert into colleges (id, name, icon, sort_no) values
  ('col1', '计算机学院', '💻', 1),
  ('col2', '经济管理学院', '📊', 2),
  ('col3', '外国语学院', '🌐', 3),
  ('col4', '机械工程学院', '⚙️', 4),
  ('col5', '艺术设计学院', '🎨', 5)
on conflict (id) do nothing;

-- 默认功能开关（幂等）
insert into feature_flags (key, value, description) values
  ('write', '{"enabled":true}'::jsonb, '写操作总开关'),
  ('ai', '{"enabled":true}'::jsonb, 'AI 助手开关'),
  ('upload', '{"enabled":true}'::jsonb, '图片上传开关'),
  ('invite_required', '{"enabled":false}'::jsonb, '注册是否必须邀请码'),
  ('seed_balance', '{"amount":200}'::jsonb, '新用户演示初始余额')
on conflict (key) do nothing;