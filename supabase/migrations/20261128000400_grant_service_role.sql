-- 20261128000400_grant_service_role.sql
-- 修复 service_role 对业务表的权限（create-admin 等管理脚本需要）
-- Supabase 默认 service_role bypass RLS，但需显式 GRANT 表权限

grant usage on schema public to service_role, anon, authenticated;
grant select, insert, update, delete on all tables in schema public to service_role;
grant select, insert, update, delete on all tables in schema public to anon;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to service_role, anon, authenticated;

