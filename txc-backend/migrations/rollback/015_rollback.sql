-- 回滚脚本：按依赖逆序恢复到执行前检查点
-- 用法：psql -f rollback/rollback_all.sql（或按需执行单个回滚）

-- 015 回滚：删除业务表写策略
drop policy if exists p_posts_insert on posts;
drop policy if exists p_posts_update on posts;
drop policy if exists p_posts_delete on posts;
drop policy if exists p_comments_insert on comments;
drop policy if exists p_comments_update on comments;
drop policy if exists p_comments_delete on comments;
drop policy if exists p_commissions_read on commissions;
drop policy if exists p_commissions_insert on commissions;
drop policy if exists p_commissions_update on commissions;
drop policy if exists p_goods_read on goods;
drop policy if exists p_goods_insert on goods;
drop policy if exists p_goods_update on goods;
drop policy if exists p_likes_insert on likes;
drop policy if exists p_likes_delete on likes;
drop policy if exists p_collections_insert on collections;
drop policy if exists p_collections_delete on collections;
drop policy if exists p_follows_insert on follows;
drop policy if exists p_follows_delete on follows;