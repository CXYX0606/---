-- 009 登录失败计数与锁定（等价原 20261127000900，原样复用）

create or replace function login_failure(
  p_user_key text,
  p_ip text,
  p_limit int default 5,
  p_lock_minutes int default 15
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_failed int;
  v_locked timestamptz;
begin
  insert into login_attempts (user_key, ip, failed_count)
  values (p_user_key, coalesce(p_ip, ''), 1)
  on conflict (user_key, ip)
  do update set failed_count = login_attempts.failed_count + 1,
                updated_at = now()
  returning failed_count into v_failed;

  if v_failed >= p_limit then
    v_locked := now() + make_interval(mins => p_lock_minutes);
    update login_attempts
       set locked_until = v_locked
     where user_key = p_user_key and ip = coalesce(p_ip, '');
  end if;

  return jsonb_build_object(
    'failedCount', v_failed,
    'lockedUntil', v_locked
  );
end;
$$;

create or replace function login_success(p_user_key text, p_ip text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  update login_attempts
     set failed_count = 0,
         locked_until = null,
         updated_at = now()
   where user_key = p_user_key and ip = coalesce(p_ip, '');
  return jsonb_build_object('ok', true);
end;
$$;

revoke execute on function login_failure(text, text, int, int) from public, anon, authenticated;
revoke execute on function login_success(text, text) from public, anon, authenticated;
grant execute on function login_failure(text, text, int, int) to service_role;
grant execute on function login_success(text, text) to service_role;