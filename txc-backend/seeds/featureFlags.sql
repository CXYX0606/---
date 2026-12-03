-- seeds/featureFlags.sql —— 5 功能开关（幂等 upsert）

insert into feature_flags (key, value, description) values
  ('write',           '{"enabled":true}'::jsonb,  '写操作总开关'),
  ('ai',              '{"enabled":true}'::jsonb,  'AI 助手开关'),
  ('upload',          '{"enabled":true}'::jsonb,  '图片上传开关'),
  ('invite_required', '{"enabled":false}'::jsonb, '注册是否必须邀请码'),
  ('seed_balance',    '{"amount":200}'::jsonb,    '新用户演示初始余额')
on conflict (key) do update set
  value = excluded.value,
  description = excluded.description;