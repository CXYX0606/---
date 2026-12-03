-- 015 业务表写策略（等价原 20261128000500）
-- 改写点：auth.uid() → auth_uid()

-- ===== posts =====
drop policy if exists p_posts_insert on posts;
create policy p_posts_insert on posts for insert to authenticated
  with check (author_id = auth_uid());

drop policy if exists p_posts_update on posts;
create policy p_posts_update on posts for update to authenticated
  using (author_id = auth_uid() or is_admin())
  with check (author_id = auth_uid() or is_admin());

drop policy if exists p_posts_delete on posts;
create policy p_posts_delete on posts for delete to authenticated
  using (author_id = auth_uid() or is_admin());

-- ===== comments =====
drop policy if exists p_comments_insert on comments;
create policy p_comments_insert on comments for insert to authenticated
  with check (author_id = auth_uid());

drop policy if exists p_comments_update on comments;
create policy p_comments_update on comments for update to authenticated
  using (author_id = auth_uid() or is_admin())
  with check (author_id = auth_uid() or is_admin());

drop policy if exists p_comments_delete on comments;
create policy p_comments_delete on comments for delete to authenticated
  using (author_id = auth_uid() or is_admin());

-- ===== commissions =====
drop policy if exists p_commissions_read on commissions;
create policy p_commissions_read on commissions for select to anon, authenticated
  using (publisher_id = auth_uid() or accepted_by = auth_uid() or is_admin() or status in ('待接单','进行中'));

drop policy if exists p_commissions_insert on commissions;
create policy p_commissions_insert on commissions for insert to authenticated
  with check (publisher_id = auth_uid());

drop policy if exists p_commissions_update on commissions;
create policy p_commissions_update on commissions for update to authenticated
  using (publisher_id = auth_uid() or accepted_by = auth_uid() or is_admin())
  with check (publisher_id = auth_uid() or accepted_by = auth_uid() or is_admin());

-- ===== goods =====
drop policy if exists p_goods_read on goods;
create policy p_goods_read on goods for select to anon, authenticated
  using (seller_id = auth_uid() or is_admin() or status in ('在售','已预订'));

drop policy if exists p_goods_insert on goods;
create policy p_goods_insert on goods for insert to authenticated
  with check (seller_id = auth_uid());

drop policy if exists p_goods_update on goods;
create policy p_goods_update on goods for update to authenticated
  using (seller_id = auth_uid() or is_admin())
  with check (seller_id = auth_uid() or is_admin());

-- ===== likes =====
drop policy if exists p_likes_insert on likes;
create policy p_likes_insert on likes for insert to authenticated
  with check (user_id = auth_uid());

drop policy if exists p_likes_delete on likes;
create policy p_likes_delete on likes for delete to authenticated
  using (user_id = auth_uid());

-- ===== collections =====
drop policy if exists p_collections_insert on collections;
create policy p_collections_insert on collections for insert to authenticated
  with check (user_id = auth_uid());

drop policy if exists p_collections_delete on collections;
create policy p_collections_delete on collections for delete to authenticated
  using (user_id = auth_uid());

-- ===== follows =====
drop policy if exists p_follows_insert on follows;
create policy p_follows_insert on follows for insert to authenticated
  with check (follower_id = auth_uid());

drop policy if exists p_follows_delete on follows;
create policy p_follows_delete on follows for delete to authenticated
  using (follower_id = auth_uid());