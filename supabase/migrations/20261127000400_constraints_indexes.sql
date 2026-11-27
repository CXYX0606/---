-- 004 唯一约束、索引、计数触发器与审计不可篡改

-- ========== 唯一约束 ==========
create unique index if not exists uq_likes_user_target
  on likes (user_id, target_type, target_id);
create unique index if not exists uq_collections_user_target
  on collections (user_id, target_type, target_id);
create unique index if not exists uq_follows_pair
  on follows (follower_id, followee_id);
create unique index if not exists uq_bids_commission_user
  on bids (commission_id, user_id);
create unique index if not exists uq_bids_commission_selected
  on bids (commission_id) where status = '选中';
create unique index if not exists uq_wants_goods_user_pending
  on wants (goods_id, user_id) where status = '待处理';
create unique index if not exists uq_reviews_commission_from
  on reviews (commission_id, from_user);
create unique index if not exists uq_transactions_order
  on transactions (order_no, type, from_user, to_user);
create unique index if not exists uq_commissions_order_no
  on commissions (order_no);
create unique index if not exists uq_goods_order_no
  on goods (order_no);
create unique index if not exists uq_posts_legacy
  on posts (author_id, legacy_id) where legacy_id is not null;
create unique index if not exists uq_commissions_legacy
  on commissions (publisher_id, legacy_id) where legacy_id is not null;
create unique index if not exists uq_goods_legacy
  on goods (seller_id, legacy_id) where legacy_id is not null;
create unique index if not exists uq_posts_migration_key
  on posts (author_id, migration_key) where migration_key is not null;
create unique index if not exists uq_commissions_migration_key
  on commissions (publisher_id, migration_key) where migration_key is not null;
create unique index if not exists uq_goods_migration_key
  on goods (seller_id, migration_key) where migration_key is not null;

-- ========== 查询索引 ==========
create index if not exists idx_posts_created on posts (created_at desc);
create index if not exists idx_posts_author on posts (author_id, created_at desc);
create index if not exists idx_posts_college on posts (college_id, created_at desc);
create index if not exists idx_posts_tags on posts using gin (tags);
create index if not exists idx_posts_title_trgm on posts using gin (title gin_trgm_ops);

create index if not exists idx_comments_post on comments (post_id, created_at);
create index if not exists idx_comments_parent on comments (parent_id);

create index if not exists idx_likes_target on likes (target_type, target_id);
create index if not exists idx_collections_target on collections (target_type, target_id);
create index if not exists idx_collections_user on collections (user_id, created_at desc);
create index if not exists idx_follows_followee on follows (followee_id);

create index if not exists idx_commissions_status_deadline on commissions (status, deadline);
create index if not exists idx_commissions_publisher on commissions (publisher_id, created_at desc);
create index if not exists idx_commissions_accepted on commissions (accepted_by, created_at desc);
create index if not exists idx_commissions_category on commissions (category, status, created_at desc);
create index if not exists idx_commissions_desc_trgm on commissions using gin (description gin_trgm_ops);

create index if not exists idx_bids_commission on bids (commission_id, status);
create index if not exists idx_bids_user on bids (user_id, created_at desc);

create index if not exists idx_goods_status on goods (status, created_at desc);
create index if not exists idx_goods_category on goods (category, status);
create index if not exists idx_goods_seller on goods (seller_id, created_at desc);
create index if not exists idx_goods_buyer on goods (buyer_id);
create index if not exists idx_goods_title_trgm on goods using gin (title gin_trgm_ops);

create index if not exists idx_wants_goods on wants (goods_id, status);
create index if not exists idx_wants_user on wants (user_id, created_at desc);

create index if not exists idx_messages_commission on messages (commission_id, created_at);

create index if not exists idx_notifications_user on notifications (user_id, is_read, created_at desc);
create index if not exists idx_notifications_ref on notifications (ref_type, ref_id);

create index if not exists idx_transactions_order on transactions (order_no);
create index if not exists idx_transactions_from on transactions (from_user, created_at desc);
create index if not exists idx_transactions_to on transactions (to_user, created_at desc);

create index if not exists idx_reviews_to on reviews (to_user, created_at desc);
create index if not exists idx_reports_status on reports (status, created_at desc);
create index if not exists idx_reports_target on reports (target_type, target_id);
create index if not exists idx_audit_created on audit_logs (created_at desc);
create index if not exists idx_audit_operator on audit_logs (operator_id, created_at desc);

create index if not exists idx_profiles_role on profiles (role);
create index if not exists idx_profiles_banned on profiles (banned);
create index if not exists idx_profiles_college on profiles (college_id);
create index if not exists idx_profiles_sid_trgm on profiles using gin (sid gin_trgm_ops);

create index if not exists idx_sessions_user on sessions (user_id, revoked);
create index if not exists idx_sessions_expires on sessions (expires_at);
create index if not exists idx_migration_runs_user on migration_runs (user_id, created_at desc);
create index if not exists idx_legacy_map_user on legacy_map (user_id, entity);
create index if not exists idx_ai_knowledge_keywords on ai_knowledge using gin (keywords);

-- ========== updated_at 触发器 ==========
select attach_updated_at('profiles');
select attach_updated_at('wallets');
select attach_updated_at('posts');
select attach_updated_at('comments');
select attach_updated_at('commissions');
select attach_updated_at('goods');
select attach_updated_at('feature_flags');
select attach_updated_at('migration_runs');
select attach_updated_at('ai_knowledge');

-- ========== 计数触发器 ==========
create or replace function trg_likes_count()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_delta int;
begin
  v_delta := case when tg_op = 'INSERT' then 1 else -1 end;
  if tg_op = 'DELETE' then
    if old.target_type = 'post' then
      update posts set like_count = greatest(0, like_count + v_delta) where id = old.target_id;
    elsif old.target_type = 'comment' then
      update comments set like_count = greatest(0, like_count + v_delta) where id = old.target_id;
    end if;
    return old;
  end if;

  if new.target_type = 'post' then
    update posts set like_count = greatest(0, like_count + v_delta) where id = new.target_id;
  elsif new.target_type = 'comment' then
    update comments set like_count = greatest(0, like_count + v_delta) where id = new.target_id;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_likes_count_ins on likes;
create trigger trg_likes_count_ins after insert on likes
  for each row execute function trg_likes_count();
drop trigger if exists trg_likes_count_del on likes;
create trigger trg_likes_count_del after delete on likes
  for each row execute function trg_likes_count();

create or replace function trg_collections_count()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_delta int;
begin
  v_delta := case when tg_op = 'INSERT' then 1 else -1 end;
  if tg_op = 'DELETE' then
    if old.target_type = 'post' then
      update posts set collect_count = greatest(0, collect_count + v_delta) where id = old.target_id;
    elsif old.target_type = 'commission' then
      update commissions set collect_count = greatest(0, collect_count + v_delta) where id = old.target_id;
    elsif old.target_type = 'goods' then
      update goods set collect_count = greatest(0, collect_count + v_delta) where id = old.target_id;
    end if;
    return old;
  end if;

  if new.target_type = 'post' then
    update posts set collect_count = greatest(0, collect_count + v_delta) where id = new.target_id;
  elsif new.target_type = 'commission' then
    update commissions set collect_count = greatest(0, collect_count + v_delta) where id = new.target_id;
  elsif new.target_type = 'goods' then
    update goods set collect_count = greatest(0, collect_count + v_delta) where id = new.target_id;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_collections_count_ins on collections;
create trigger trg_collections_count_ins after insert on collections
  for each row execute function trg_collections_count();
drop trigger if exists trg_collections_count_del on collections;
create trigger trg_collections_count_del after delete on collections
  for each row execute function trg_collections_count();

create or replace function trg_comments_count()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'INSERT' then
    update posts set comment_count = greatest(0, comment_count + 1) where id = new.post_id;
    return new;
  end if;
  update posts set comment_count = greatest(0, comment_count - 1) where id = old.post_id;
  return old;
end;
$$;

drop trigger if exists trg_comments_count_ins on comments;
create trigger trg_comments_count_ins after insert on comments
  for each row execute function trg_comments_count();
drop trigger if exists trg_comments_count_del on comments;
create trigger trg_comments_count_del after delete on comments
  for each row execute function trg_comments_count();

-- ========== 审计日志只追加 ==========
create or replace function forbid_audit_mutation()
returns trigger
language plpgsql
as $$
begin
  raise exception 'AUDIT_LOG_IMMUTABLE';
end;
$$;

drop trigger if exists trg_audit_immutable on audit_logs;
create trigger trg_audit_immutable before update or delete on audit_logs
  for each row execute function forbid_audit_mutation();

revoke update, delete on audit_logs from anon, authenticated;