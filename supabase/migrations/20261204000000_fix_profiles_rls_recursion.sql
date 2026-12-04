-- 20261204000000_fix_profiles_rls_recursion.sql
-- 修复 profiles 表的 RLS 自递归：42P17 infinite recursion detected in policy for relation "profiles"
--
-- 原因：20261128000100_real_name_credit.sql 里新增的 profiles_realname_self 策略，
--       作用在 profiles 上却在策略内部 select profiles，PostgreSQL 判定为递归，
--       导致任何账号读写 profiles 全部 500（登录后读自己资料即失败）。
-- 处理：删除该重复策略（原有的 p_profiles_self 已覆盖「本人或管理员」），
--       并把其它表里"内联查 profiles 判断管理员"的写法统一换成 is_admin()。

-- 1) 删除递归策略（重复且致命）
drop policy if exists "profiles_realname_self" on profiles;

-- 2) credit_logs 的管理员判断改用 security definer 的 is_admin()，避免再次触发 profiles 策略
drop policy if exists "credit_logs_self_read" on credit_logs;
create policy "credit_logs_self_read" on credit_logs for select to authenticated
  using (auth.uid() = user_id or is_admin());

-- 3) 自检：列出 profiles 上所有策略及其表达式，确认不再有 from profiles 的自引用
--    执行后可手动核对输出，应只剩 p_profiles_self / p_profiles_update 之类不含子查询的策略
select polname,
       pg_get_expr(polqual, polrelid) as using_expr
from pg_policy
where polrelid = 'profiles'::regclass
order by polname;
