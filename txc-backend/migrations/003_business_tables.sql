-- 003 业务领域表（16 张，等价原 20261127000300，原样复用）

create table if not exists posts (
  id uuid primary key default gen_random_uuid(),
  author_id uuid references profiles(id) on delete restrict,
  title text not null,
  content text not null,
  tags text[] not null default '{}',
  college_id text references colleges(id),
  images text[] not null default '{}',
  anonymous boolean not null default false,
  is_notice boolean not null default false,
  like_count int not null default 0 check (like_count >= 0),
  collect_count int not null default 0 check (collect_count >= 0),
  comment_count int not null default 0 check (comment_count >= 0),
  report_count int not null default 0 check (report_count >= 0),
  status text not null default 'active' check (status in ('active', 'hidden', 'deleted')),
  legacy_id text,
  migration_key text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint posts_title_chk check (length(title) between 1 and 100),
  constraint posts_content_chk check (length(content) between 1 and 5000)
);

create table if not exists comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references posts(id) on delete cascade,
  author_id uuid references profiles(id) on delete restrict,
  content text not null,
  parent_id uuid references comments(id) on delete cascade,
  like_count int not null default 0 check (like_count >= 0),
  status text not null default 'active' check (status in ('active', 'hidden', 'deleted')),
  legacy_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint comments_content_chk check (length(content) between 1 and 500)
);

create table if not exists likes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  target_type target_type not null check (target_type in ('post', 'comment')),
  target_id uuid not null,
  created_at timestamptz not null default now()
);

create table if not exists collections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  target_type target_type not null
    check (target_type in ('post', 'commission', 'goods')),
  target_id uuid not null,
  created_at timestamptz not null default now()
);

create table if not exists follows (
  id uuid primary key default gen_random_uuid(),
  follower_id uuid not null references profiles(id) on delete cascade,
  followee_id uuid not null references profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint follows_not_self_chk check (follower_id <> followee_id)
);

create table if not exists commissions (
  id uuid primary key default gen_random_uuid(),
  order_no text not null,
  publisher_id uuid not null references profiles(id) on delete restrict,
  title text not null,
  description text not null,
  category text not null,
  price numeric(12,2) not null check (price > 0),
  deadline timestamptz,
  location text not null default '',
  bargainable boolean not null default false,
  status commission_status not null default '待接单',
  accepted_by uuid references profiles(id) on delete restrict,
  frozen boolean not null default false,
  frozen_amount numeric(12,2) not null default 0 check (frozen_amount >= 0),
  collect_count int not null default 0 check (collect_count >= 0),
  images text[] not null default '{}',
  timeline jsonb not null default '[]'::jsonb,
  legacy_id text,
  migration_key text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint commissions_frozen_chk check (not frozen or frozen_amount > 0)
);

create table if not exists bids (
  id uuid primary key default gen_random_uuid(),
  commission_id uuid not null references commissions(id) on delete cascade,
  user_id uuid not null references profiles(id) on delete cascade,
  quote numeric(12,2) not null check (quote > 0),
  note text not null default '',
  status bid_status not null default '待选',
  legacy_id text,
  created_at timestamptz not null default now()
);

create table if not exists goods (
  id uuid primary key default gen_random_uuid(),
  order_no text not null,
  seller_id uuid not null references profiles(id) on delete restrict,
  title text not null,
  description text not null,
  category text not null,
  quality text not null,
  price numeric(12,2) not null check (price > 0),
  origin numeric(12,2) not null default 0 check (origin >= 0),
  location text not null default '',
  contact text not null default '',
  bargainable boolean not null default false,
  status goods_status not null default '在售',
  buyer_id uuid references profiles(id) on delete set null,
  sold_at timestamptz,
  collect_count int not null default 0 check (collect_count >= 0),
  images text[] not null default '{}',
  legacy_id text,
  migration_key text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists wants (
  id uuid primary key default gen_random_uuid(),
  goods_id uuid not null references goods(id) on delete cascade,
  user_id uuid not null references profiles(id) on delete cascade,
  note text not null default '',
  status want_status not null default '待处理',
  legacy_id text,
  created_at timestamptz not null default now()
);

create table if not exists messages (
  id uuid primary key default gen_random_uuid(),
  commission_id uuid not null references commissions(id) on delete cascade,
  sender_id uuid not null references profiles(id) on delete cascade,
  content text not null,
  created_at timestamptz not null default now(),
  constraint messages_content_chk check (length(content) between 1 and 1000)
);

create table if not exists notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  type notification_type not null,
  content text not null,
  ref_type target_type,
  ref_id uuid,
  is_read boolean not null default false,
  dedupe_key text unique,
  expires_at timestamptz not null default now() + interval '90 days',
  created_at timestamptz not null default now()
);

create table if not exists transactions (
  id uuid primary key default gen_random_uuid(),
  type transaction_type not null,
  ref_id uuid,
  from_user uuid references profiles(id) on delete restrict,
  to_user uuid references profiles(id) on delete restrict,
  amount numeric(12,2) not null check (amount > 0),
  balance_after numeric(12,2) not null check (balance_after >= 0),
  order_no text not null,
  description text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists reviews (
  id uuid primary key default gen_random_uuid(),
  commission_id uuid not null references commissions(id) on delete cascade,
  from_user uuid not null references profiles(id) on delete restrict,
  to_user uuid not null references profiles(id) on delete restrict,
  score int not null check (score between 1 and 5),
  content text not null default '',
  legacy_id text,
  created_at timestamptz not null default now()
);

create table if not exists reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references profiles(id) on delete cascade,
  target_type target_type not null,
  target_id uuid not null,
  reason text not null,
  status report_status not null default '待处理',
  result text,
  handled_by uuid references profiles(id) on delete set null,
  handled_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists audit_logs (
  id uuid primary key default gen_random_uuid(),
  action text not null,
  detail text not null default '',
  operator_id uuid references profiles(id) on delete set null,
  target_type text,
  target_id text,
  ip text,
  user_agent text,
  created_at timestamptz not null default now()
);

create table if not exists ai_knowledge (
  id uuid primary key default gen_random_uuid(),
  question text not null default '',
  keywords text[] not null default '{}',
  answer text not null,
  enabled boolean not null default true,
  updated_at timestamptz not null default now()
);