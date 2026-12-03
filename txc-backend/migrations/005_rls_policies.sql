-- 005 RLS 函数与策略矩阵（等价原 20261127000500）
-- 改写点：auth.uid() → auth_uid()、auth.jwt() → auth_jwt()
-- 新增 auth_uid()/auth_jwt() 等价函数，使原 RLS 策略可解析

-- ========== auth_uid() / auth_jwt() 等价函数 ==========
create or replace function auth_uid()
returns uuid
language sql
stable
as $$
  select (current_setting('request.jwt.claims', true)::jsonb ->> 'sub')::uuid;
$$;

create or replace function auth_jwt()
returns jsonb
language sql
stable
as $$
  select current_setting('request.jwt.claims', true)::jsonb;
$$;

-- ========== 基础判定函数 ==========
create or replace function is_admin()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(
    (auth_jwt() -> 'app_metadata' ->> 'role') = 'admin'
    or exists (
      select 1 from profiles p
      where p.id = auth_uid() and p.role = 'admin'
    ),
    false
  );
$$;

create or replace function is_verified()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(
    (select p.verified and not p.banned from profiles p where p.id = auth_uid()),
    false
  );
$$;

create or replace function is_participant(p_commission_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from commissions c
    where c.id = p_commission_id
      and (c.publisher_id = auth_uid() or c.accepted_by = auth_uid())
  );
$$;

create or replace function is_trade_party(p_goods_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from goods g
    where g.id = p_goods_id
      and (g.seller_id = auth_uid() or g.buyer_id = auth_uid())
  );
$$;

-- ========== 开启 RLS ==========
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
    execute format('alter table %I enable row level security', t);
  end loop;
end;
$$;

-- ========== 列级读权限 ==========
grant select on colleges to anon, authenticated;
grant select on feature_flags to anon, authenticated;
grant select on ai_knowledge to anon, authenticated;
grant select on reviews to anon, authenticated;
grant select on posts to anon, authenticated;
grant select on comments to anon, authenticated;

grant select (id, name, sid, class_name, phone, college_id, verified, role, banned, credit, bio, avatar_url, created_at, updated_at)
  on profiles to authenticated;
grant select (id, order_no, seller_id, title, description, category, quality, price, origin,
              location, bargainable, status, buyer_id, sold_at, collect_count, images, created_at, updated_at)
  on goods to anon, authenticated;
grant select on commissions to anon, authenticated;
grant select on bids to authenticated;
grant select on wallets to authenticated;
grant select on sessions to authenticated;
grant select on likes to authenticated;
grant select on collections to authenticated;
grant select on follows to authenticated;
grant select on wants to authenticated;
grant select on messages to authenticated;
grant select on notifications to authenticated;
grant select on transactions to authenticated;
grant select on reports to authenticated;
grant select on audit_logs to authenticated;
grant select on migration_runs to authenticated;
grant select on legacy_map to authenticated;

-- ========== 策略 ==========
drop policy if exists p_colleges_read on colleges;
create policy p_colleges_read on colleges for select to anon, authenticated using (true);

drop policy if exists p_flags_read on feature_flags;
create policy p_flags_read on feature_flags for select to anon, authenticated using (true);

drop policy if exists p_ai_read on ai_knowledge;
create policy p_ai_read on ai_knowledge for select to anon, authenticated using (enabled);

drop policy if exists p_reviews_read on reviews;
create policy p_reviews_read on reviews for select to anon, authenticated using (true);

drop policy if exists p_profiles_self on profiles;
create policy p_profiles_self on profiles for select to authenticated
  using (id = auth_uid() or is_admin());

drop policy if exists p_wallets_self on wallets;
create policy p_wallets_self on wallets for select to authenticated
  using (user_id = auth_uid() or is_admin());

drop policy if exists p_sessions_self on sessions;
create policy p_sessions_self on sessions for select to authenticated
  using (user_id = auth_uid() or is_admin());

drop policy if exists p_posts_read on posts;
create policy p_posts_read on posts for select to anon, authenticated
  using (status = 'active' or author_id = auth_uid() or is_admin());

drop policy if exists p_comments_read on comments;
create policy p_comments_read on comments for select to anon, authenticated
  using (status = 'active' or author_id = auth_uid() or is_admin());

drop policy if exists p_likes_self on likes;
create policy p_likes_self on likes for select to authenticated
  using (user_id = auth_uid() or is_admin());

drop policy if exists p_collections_self on collections;
create policy p_collections_self on collections for select to authenticated
  using (user_id = auth_uid() or is_admin());

drop policy if exists p_follows_self on follows;
create policy p_follows_self on follows for select to authenticated
  using (follower_id = auth_uid() or followee_id = auth_uid() or is_admin());

drop policy if exists p_commissions_read on commissions;
create policy p_commissions_read on commissions for select to anon, authenticated
  using (true);

drop policy if exists p_bids_read on bids;
create policy p_bids_read on bids for select to authenticated
  using (
    user_id = auth_uid()
    or is_admin()
    or exists (
      select 1 from commissions c
      where c.id = bids.commission_id and c.publisher_id = auth_uid()
    )
  );

drop policy if exists p_goods_read on goods;
create policy p_goods_read on goods for select to anon, authenticated
  using (true);

drop policy if exists p_wants_read on wants;
create policy p_wants_read on wants for select to authenticated
  using (
    user_id = auth_uid()
    or is_admin()
    or exists (
      select 1 from goods g
      where g.id = wants.goods_id and g.seller_id = auth_uid()
    )
  );

drop policy if exists p_messages_party on messages;
create policy p_messages_party on messages for select to authenticated
  using (is_participant(commission_id) or is_admin());

drop policy if exists p_notifications_self on notifications;
create policy p_notifications_self on notifications for select to authenticated
  using (user_id = auth_uid());

drop policy if exists p_transactions_self on transactions;
create policy p_transactions_self on transactions for select to authenticated
  using (from_user = auth_uid() or to_user = auth_uid() or is_admin());

drop policy if exists p_reports_self on reports;
create policy p_reports_self on reports for select to authenticated
  using (reporter_id = auth_uid() or is_admin());

drop policy if exists p_audit_admin on audit_logs;
create policy p_audit_admin on audit_logs for select to authenticated
  using (is_admin());

drop policy if exists p_migration_self on migration_runs;
create policy p_migration_self on migration_runs for select to authenticated
  using (user_id = auth_uid() or is_admin());

drop policy if exists p_legacy_map_self on legacy_map;
create policy p_legacy_map_self on legacy_map for select to authenticated
  using (user_id = auth_uid() or is_admin());

-- 举报插入（其他写入口一律走受信服务层）
grant insert on reports to authenticated;
drop policy if exists p_reports_insert on reports;
create policy p_reports_insert on reports for insert to authenticated
  with check (reporter_id = auth_uid());