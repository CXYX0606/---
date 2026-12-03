-- 建表SQL_业务表.sql
-- 用途：在腾讯云开发 CloudBase 的 SQL 编辑器中一键执行，建立 posts/commissions/goods/comments 四张业务表，
--       实现多用户内容互通（A 发帖/委托/闲置 → B 刷新可见）。
-- 来源：《校园帮平台多端多用户联机改造手册》路线 A · 第 3 步。
-- 执行位置：腾讯云开发控制台 → 你的环境 → 数据库 → SQL 编辑器 → 粘贴 → 执行。
-- 说明：字段名 snake_case，与前端 api.js 的 toDbDto 转换 + store.js syncFromCloud 读取一致。
--       主键 bigserial（自增整数），无外键约束（CloudBase 无 profiles 表，author_id 用 text）。

-- ============ 1. 帖子表 posts ============
create table if not exists public.posts (
  id            bigserial primary key,
  author_id     text,
  title         text not null,
  content       text,
  tags          text[] not null default '{}',
  college_id    text,
  images        text[] not null default '{}',
  anonymous     boolean not null default false,
  is_notice     boolean not null default false,
  status        text not null default 'active',
  like_count    int not null default 0,
  collect_count int not null default 0,
  comment_count int not null default 0,
  report_count  int not null default 0,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
alter table public.posts enable row level security;
grant select, insert, update, delete on public.posts to anon;
grant usage, select on sequence public.posts_id_seq to anon;
create policy "posts_anon_all" on public.posts for all to anon using (true) with check (true);

-- ============ 2. 委托表 commissions ============
create table if not exists public.commissions (
  id          bigserial primary key,
  publisher_id text not null,
  title       text not null,
  description text,
  category    text,
  price       numeric(12,2) not null default 0,
  deadline    timestamptz,
  location    text not null default '',
  order_no    text,
  status      text not null default '待接单',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
alter table public.commissions enable row level security;
grant select, insert, update, delete on public.commissions to anon;
grant usage, select on sequence public.commissions_id_seq to anon;
create policy "commissions_anon_all" on public.commissions for all to anon using (true) with check (true);

-- ============ 3. 闲置表 goods ============
create table if not exists public.goods (
  id         bigserial primary key,
  seller_id  text not null,
  title      text not null,
  description text,
  category   text,
  quality    text,
  price      numeric(12,2) not null default 0,
  origin     numeric(12,2) not null default 0,
  location   text not null default '',
  contact    text not null default '',
  order_no   text,
  status     text not null default '在售',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.goods enable row level security;
grant select, insert, update, delete on public.goods to anon;
grant usage, select on sequence public.goods_id_seq to anon;
create policy "goods_anon_all" on public.goods for all to anon using (true) with check (true);

-- ============ 4. 评论表 comments ============
create table if not exists public.comments (
  id         bigserial primary key,
  post_id    bigint,
  author_id  text,
  content    text,
  parent_id  bigint,
  status     text not null default 'active',
  like_count int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.comments enable row level security;
grant select, insert, update, delete on public.comments to anon;
grant usage, select on sequence public.comments_id_seq to anon;
create policy "comments_anon_all" on public.comments for all to anon using (true) with check (true);

-- ============ 5. 验证：执行后左侧表列表应出现 posts/commissions/goods/comments 四张表 ============
-- 可选：插一条示例帖子，验证写入链路（删掉即可）
-- insert into public.posts (author_id, title, content, tags, college_id)
-- values ('u1', '多用户互通测试帖', '如果你在另一个设备/浏览器看到这条帖子，说明多用户内容互通已成功。', '{#测试}', 'col1');