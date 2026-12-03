-- 005 回滚：删除 RLS 策略与等价函数
do $$
declare
  t text;
begin
  foreach t in array array[
    'colleges', 'profiles', 'wallets', 'sessions', 'login_attempts',
    'idempotency_keys', 'feature_flags', 'migration_runs', 'legacy_map', 'notification_outbox',
    'posts', 'comments', 'likes', 'collections', 'follows', 'commissions', 'bids',
    'goods', 'wants', 'messages', 'notifications', 'transactions', 'reviews',
    'reports', 'audit_logs', 'ai_knowledge'
  ]
  loop
    execute format('alter table %I disable row level security', t);
  end loop;
end;
$$;
drop function if exists auth_uid();
drop function if exists auth_jwt();
drop function if exists is_admin();
drop function if exists is_verified();
drop function if exists is_participant(uuid);
drop function if exists is_trade_party(uuid);