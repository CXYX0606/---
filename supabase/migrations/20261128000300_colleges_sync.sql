-- 20261128000300_colleges_sync.sql
-- 学院字典同步：与离线版 store.js 的 8 学院保持一致（规格：八学院固定名称不得改动缺项）
-- 同时给 colleges 表补充 desc 列（学院简介）

-- ===== 1. colleges 表增加 desc 列（desc 是 SQL 保留字，须双引号） =====
alter table colleges add column if not exists "desc" text default '';

-- ===== 2. upsert 8 学院（col1~col5 改名改图标，col6~col8 新增） =====
insert into colleges (id, name, icon, sort_no, "desc") values
  ('col1', '人工智能学院',       '🤖', 1, '聚焦人工智能与机器学习前沿'),
  ('col2', '文旅与公共管理学院', '🏛️', 2, '培养文旅运营与公共管理人才'),
  ('col3', '智能网联学院',       '🛰️', 3, '智能网联汽车与车联网技术'),
  ('col4', '食品健康学院',       '🍎', 4, '食品科学与健康营养研究'),
  ('col5', '数字商贸学院',       '💼', 5, '数字化商业与电子商务创新'),
  ('col6', '艺术与新媒体学院',   '🎨', 6, '艺术设计与新媒体创作'),
  ('col7', '智慧城建学院',       '🏙️', 7, '智慧城市与建筑工程技术'),
  ('col8', '智能制造学院',       '⚙️', 8, '智能制造与工业自动化')
on conflict (id) do update set
  name = excluded.name,
  icon = excluded.icon,
  sort_no = excluded.sort_no,
  "desc" = excluded."desc";

-- ===== 回滚 =====
-- alter table colleges drop column if exists "desc";