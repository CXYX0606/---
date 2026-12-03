-- 20261203000100_revoke_session_permission.sql
-- 修复 revoke_session 权限：前端用 authenticated 角色调用报 permission denied
-- 1. 函数内加调用者校验（只能吊销自己的会话，管理员除外）
-- 2. 授予 authenticated 执行权限

create or replace function revoke_session(
  p_user uuid,
  p_session_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_count int;
begin
  -- 权限校验：必须登录，且只能吊销自己的会话（管理员除外）
  if auth.uid() is null then
    raise exception 'UNAUTHORIZED' using errcode = '42501';
  end if;
  if auth.uid() <> p_user and not is_admin() then
    raise exception 'FORBIDDEN: 只能吊销自己的会话' using errcode = '42501';
  end if;

  if p_session_id is null then
    update sessions
       set revoked = true, last_used_at = now()
     where user_id = p_user and revoked = false;
  else
    update sessions
       set revoked = true, last_used_at = now()
     where user_id = p_user and id = p_session_id;
  end if;

  get diagnostics v_count = row_count;

  insert into audit_logs (action, detail, operator_id)
  values ('session_revoke', '吊销会话 ' || coalesce(p_session_id::text, 'all'), p_user);

  return jsonb_build_object('revoked', v_count);
end;
$$;

-- 权限：authenticated 可调用（函数内已做 auth.uid() 校验），service_role 保留
revoke execute on function revoke_session(uuid, uuid) from public, anon, authenticated;
grant execute on function revoke_session(uuid, uuid) to authenticated, service_role;