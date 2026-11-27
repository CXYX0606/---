-- 007 资金事务原语：记账、冻结、解冻、划转
-- 全部 SECURITY DEFINER；仅允许 service_role 与受信 RPC 调用，不向 anon/authenticated 开放。

create or replace function wallet_apply(p_user uuid, p_delta numeric)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_balance numeric(12,2);
  v_frozen numeric(12,2);
  v_version int;
begin
  if p_user is null then
    raise exception 'INVALID_USER';
  end if;

  select balance, frozen, version
    into v_balance, v_frozen, v_version
    from wallets
   where user_id = p_user
     for update;

  if not found then
    raise exception 'WALLET_NOT_FOUND';
  end if;

  if v_balance + p_delta < 0 then
    raise exception 'INSUFFICIENT_BALANCE';
  end if;

  update wallets
     set balance = v_balance + p_delta,
         version = v_version + 1
   where user_id = p_user;

  return jsonb_build_object(
    'userId', p_user,
    'balance', v_balance + p_delta,
    'frozen', v_frozen,
    'version', v_version + 1
  );
end;
$$;

create or replace function wallet_freeze(p_user uuid, p_amount numeric)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_balance numeric(12,2);
  v_frozen numeric(12,2);
  v_version int;
begin
  if p_amount is null or p_amount <= 0 then
    raise exception 'INVALID_AMOUNT';
  end if;

  select balance, frozen, version
    into v_balance, v_frozen, v_version
    from wallets
   where user_id = p_user
     for update;

  if not found then
    raise exception 'WALLET_NOT_FOUND';
  end if;

  if v_balance < p_amount then
    raise exception 'INSUFFICIENT_BALANCE';
  end if;

  update wallets
     set balance = v_balance - p_amount,
         frozen = v_frozen + p_amount,
         version = v_version + 1
   where user_id = p_user;

  return jsonb_build_object(
    'userId', p_user,
    'balance', v_balance - p_amount,
    'frozen', v_frozen + p_amount,
    'version', v_version + 1
  );
end;
$$;

create or replace function wallet_unfreeze(p_user uuid, p_amount numeric, p_to_balance boolean default true)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_balance numeric(12,2);
  v_frozen numeric(12,2);
  v_version int;
begin
  if p_amount is null or p_amount <= 0 then
    raise exception 'INVALID_AMOUNT';
  end if;

  select balance, frozen, version
    into v_balance, v_frozen, v_version
    from wallets
   where user_id = p_user
     for update;

  if not found then
    raise exception 'WALLET_NOT_FOUND';
  end if;

  if v_frozen < p_amount then
    raise exception 'INSUFFICIENT_FROZEN';
  end if;

  update wallets
     set frozen = v_frozen - p_amount,
         balance = case when p_to_balance then v_balance + p_amount else v_balance end,
         version = v_version + 1
   where user_id = p_user;

  return jsonb_build_object(
    'userId', p_user,
    'balance', case when p_to_balance then v_balance + p_amount else v_balance end,
    'frozen', v_frozen - p_amount,
    'version', v_version + 1
  );
end;
$$;

-- 双方划转：固定按用户 ID 排序加锁，避免死锁
create or replace function wallet_transfer(
  p_from uuid,
  p_to uuid,
  p_amount numeric,
  p_order_no text,
  p_type text default '闲置购买'
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_first uuid;
  v_second uuid;
  v_from_balance numeric(12,2);
  v_to_balance numeric(12,2);
  v_version int;
begin
  if p_amount is null or p_amount <= 0 then
    raise exception 'INVALID_AMOUNT';
  end if;
  if p_from = p_to then
    raise exception 'INVALID_TRANSFER_TARGET';
  end if;

  if p_from < p_to then
    v_first := p_from;
    v_second := p_to;
  else
    v_first := p_to;
    v_second := p_from;
  end if;

  perform 1 from wallets where user_id = v_first for update;
  perform 1 from wallets where user_id = v_second for update;

  select balance into v_from_balance from wallets where user_id = p_from;
  select balance into v_to_balance from wallets where user_id = p_to;

  if v_from_balance is null or v_to_balance is null then
    raise exception 'WALLET_NOT_FOUND';
  end if;

  if v_from_balance < p_amount then
    raise exception 'INSUFFICIENT_BALANCE';
  end if;

  update wallets set balance = balance - p_amount, version = version + 1
   where user_id = p_from returning balance, version into v_from_balance, v_version;
  update wallets set balance = balance + p_amount, version = version + 1
   where user_id = p_to returning balance into v_to_balance;

  return jsonb_build_object(
    'orderNo', p_order_no,
    'type', p_type,
    'amount', p_amount,
    'fromBalanceAfter', v_from_balance,
    'toBalanceAfter', v_to_balance
  );
end;
$$;

-- 收回执行权限：仅 service_role 可调用
revoke execute on function wallet_apply(uuid, numeric) from public, anon, authenticated;
revoke execute on function wallet_freeze(uuid, numeric) from public, anon, authenticated;
revoke execute on function wallet_unfreeze(uuid, numeric, boolean) from public, anon, authenticated;
revoke execute on function wallet_transfer(uuid, uuid, numeric, text, text) from public, anon, authenticated;
grant execute on function wallet_apply(uuid, numeric) to service_role;
grant execute on function wallet_freeze(uuid, numeric) to service_role;
grant execute on function wallet_unfreeze(uuid, numeric, boolean) to service_role;
grant execute on function wallet_transfer(uuid, uuid, numeric, text, text) to service_role;