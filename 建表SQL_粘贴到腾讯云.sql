-- 建表SQL_粘贴到腾讯云.sql
-- 用途：在腾讯云开发 CloudBase 的 SQL 编辑器中一键执行，建立 campus_posts 表并授权访客读写。
-- 来源：《校园帮平台多端多用户联机改造手册》路线 A · 第 2 步。
-- 执行位置：腾讯云开发控制台 → 你的环境 → 数据库 → SQL 编辑器 → 粘贴 → 执行。

-- 1. 建帖子表（每行一条帖子）
create table if not exists public.campus_posts (
  id         bigserial primary key,
  college    varchar(100),
  author     varchar(100),
  title      varchar(255) not null,
  content    text,
  created_at timestamptz not null default now()
);

-- 2. 开启行级安全（RLS）
alter table public.campus_posts enable row level security;

-- 3. 允许访客（anon 角色）读写
grant select, insert, delete on public.campus_posts to anon;
grant usage, select on sequence public.campus_posts_id_seq to anon;

-- 4. 放开 anon 的全表策略（演示用；生产应按需收紧）
create policy "campus_posts_anon_all" on public.campus_posts
  for all to anon using (true) with check (true);

-- 5. 插一条示例数据，执行后左侧应能看到 campus_posts 表且有一条"欢迎使用校园帮"
insert into public.campus_posts (college, author, title, content)
values ('col1', '管理员', '欢迎使用校园帮', '这是一条示例帖子，证明网页→云数据库链路已通。删掉即可。')
on conflict do nothing;