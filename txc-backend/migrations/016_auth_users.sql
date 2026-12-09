-- 016 auth_users 表（自建认证表，承接原 auth.users 数据）
-- 幂等：create table if not exists

create table if not exists auth_users (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  password_hash text not null,
  email_confirm boolean not null default true,
  app_metadata jsonb not null default '{}'::jsonb,
  user_metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_auth_users_email on auth_users (email);