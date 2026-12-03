-- 013 学院字典同步：8 学院（等价原 20261128000300，原样复用）

alter table colleges add column if not exists "desc" text default '';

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