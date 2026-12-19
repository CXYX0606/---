create table if not exists goods_offers (
  id uuid primary key default gen_random_uuid(),
  goods_id uuid not null references goods(id) on delete cascade,
  buyer_id uuid not null references profiles(id) on delete cascade,
  seller_id uuid not null references profiles(id) on delete cascade,
  from_role text not null check (from_role in ('buyer', 'seller')),
  amount numeric(12,2) not null check (amount > 0 and amount <= 100000),
  message text not null default '' check (length(message) <= 200),
  status text not null default '待回应' check (status in ('待回应', '已接受', '已拒绝', '已反报价')),
  parent_id uuid references goods_offers(id) on delete set null,
  round int not null default 1 check (round >= 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_goods_offers_goods on goods_offers (goods_id, created_at desc);
create index if not exists idx_goods_offers_buyer on goods_offers (buyer_id, created_at desc);
create unique index if not exists uq_goods_offers_pending_buyer on goods_offers (goods_id, buyer_id) where status = '待回应';

create table if not exists goods_trades (
  id uuid primary key default gen_random_uuid(),
  goods_id uuid not null references goods(id) on delete cascade,
  buyer_id uuid not null references profiles(id) on delete restrict,
  seller_id uuid not null references profiles(id) on delete restrict,
  amount numeric(12,2) not null check (amount > 0),
  status text not null default '待面交' check (status in ('待面交', '已完成', '已取消')),
  seller_confirmed boolean not null default false,
  buyer_confirmed boolean not null default false,
  seller_confirmed_at timestamptz,
  buyer_confirmed_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists uq_goods_trades_goods on goods_trades (goods_id);
create index if not exists idx_goods_trades_buyer on goods_trades (buyer_id, created_at desc);
create index if not exists idx_goods_trades_seller on goods_trades (seller_id, created_at desc);

alter table goods_trades drop constraint if exists goods_trades_status_check;
alter table goods_trades add constraint goods_trades_status_check check (status in ('待面交', '已完成', '已取消'));

create table if not exists goods_reviews (
  id uuid primary key default gen_random_uuid(),
  trade_id uuid not null references goods_trades(id) on delete cascade,
  goods_id uuid not null references goods(id) on delete cascade,
  from_user uuid not null references profiles(id) on delete cascade,
  to_user uuid not null references profiles(id) on delete cascade,
  rating text not null check (rating in ('好评', '中评', '差评')),
  content text not null default '' check (length(content) <= 500),
  created_at timestamptz not null default now(),
  constraint goods_reviews_no_self check (from_user <> to_user)
);

create unique index if not exists uq_goods_reviews_trade_from on goods_reviews (trade_id, from_user);
create index if not exists idx_goods_reviews_goods on goods_reviews (goods_id, created_at desc);
create index if not exists idx_goods_reviews_to on goods_reviews (to_user, created_at desc);

insert into credit_rules (code, name, deduct, delta, enabled, scene, description)
values ('BAD_REVIEW', '交易收到差评', 2, -2, true, '闲置', '闲置交易完成后收到差评自动扣分')
on conflict (code) do update set
  name = excluded.name,
  deduct = excluded.deduct,
  delta = excluded.delta,
  enabled = excluded.enabled,
  scene = excluded.scene,
  description = excluded.description;
