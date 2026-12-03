-- 008 注册事务函数（等价原 20261127000800）
-- 改写点：insert profiles 不依赖 Supabase auth.users，直接用传入的 p_user

create or replace function register_profile_and_wallet(
  p_user uuid,
  p_sid text,
  p_name text,
  p_class text,
  p_phone text,
  p_college text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_balance numeric(12,2) := 0;
  v_profile profiles;
begin
  select coalesce((value ->> 'amount')::numeric, 0)
    into v_balance
    from feature_flags
   where key = 'seed_balance';

  if v_balance is null then
    v_balance := 0;
  end if;

  insert into profiles (id, name, sid, class_name, phone, college_id, verified, role, credit)
  values (p_user, p_name, p_sid, p_class, p_phone, p_college, false, 'user', 80)
  returning * into v_profile;

  insert into wallets (user_id, balance, frozen, version)
  values (p_user, v_balance, 0, 0);

  insert into audit_logs (action, detail, operator_id)
  values ('register', '新用户 ' || p_sid, p_user);

  return jsonb_build_object(
    'id', v_profile.id,
    'name', v_profile.name,
    'sid', mask_sid(v_profile.sid),
    'class', v_profile.class_name,
    'phone', mask_phone(v_profile.phone),
    'college', v_profile.college_id,
    'verified', v_profile.verified,
    'role', v_profile.role,
    'credit', v_profile.credit,
    'avatar', v_profile.avatar_url,
    'balance', v_balance
  );
exception
  when unique_violation then
    raise exception 'DUPLICATE_SID';
end;
$$;

revoke execute on function register_profile_and_wallet(uuid, text, text, text, text, text)
  from public, anon, authenticated;
grant execute on function register_profile_and_wallet(uuid, text, text, text, text, text)
  to service_role;