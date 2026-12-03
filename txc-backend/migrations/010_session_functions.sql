-- 010 会话吊销函数（等价原 20261127001000，原样复用）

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

revoke execute on function revoke_session(uuid, uuid) from public, anon, authenticated;
grant execute on function revoke_session(uuid, uuid) to service_role;