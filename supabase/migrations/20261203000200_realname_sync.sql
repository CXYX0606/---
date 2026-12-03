-- 20261203000200_realname_sync.sql
-- 修复实名认证多设备不同步：提交/审核只改本地不推云端，且 me() 拉不到 real_name_status
-- 1. 新增 submit_real_name / audit_real_name RPC（security definer，绕过 RLS 做权限校验）
-- 2. 补 grant select 实名状态字段（非敏感），使 me() 能拉到 real_name_status

-- ===== 1. 学生提交实名认证 =====
create or replace function submit_real_name(
  p_user uuid,
  p_id_card_type text,
  p_id_card_no text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  -- 权限校验：只能提交自己的实名
  if auth.uid() is null or auth.uid() <> p_user then
    raise exception 'FORBIDDEN: 只能提交自己的实名认证' using errcode = '42501';
  end if;
  if p_id_card_type is null or p_id_card_type = '' or p_id_card_no is null or p_id_card_no = '' then
    raise exception '请填写证件类型和证件号' using errcode = '22P02';
  end if;
  -- 已通过的不允许重复提交
  if exists (select 1 from profiles where id = p_user and real_name_status = '已通过') then
    raise exception '已通过实名认证，无需重复提交' using errcode = 'P0001';
  end if;
  update profiles
    set id_card_type = p_id_card_type,
        id_card_no = p_id_card_no,
        real_name_status = '待审核',
        real_name_submit_at = now(),
        real_name_reject_reason = '',
        updated_at = now()
    where id = p_user;
  return jsonb_build_object('ok', true);
end;
$$;

-- ===== 2. 管理员审核实名 =====
create or replace function audit_real_name(
  p_user uuid,
  p_pass boolean,
  p_reason text default '',
  p_operator uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  -- 权限校验：仅管理员可审核
  if auth.uid() is null or not is_admin() then
    raise exception 'FORBIDDEN: 仅管理员可审核实名' using errcode = '42501';
  end if;
  if not p_pass and (p_reason is null or p_reason = '') then
    raise exception '驳回必须填写原因' using errcode = '22P02';
  end if;
  -- 只能审核待审核状态
  if not exists (select 1 from profiles where id = p_user and real_name_status = '待审核') then
    raise exception '该用户不在待审核状态' using errcode = 'P0001';
  end if;
  update profiles
    set real_name_status = case when p_pass then '已通过' else '已驳回' end,
        real_name_audit_at = now(),
        real_name_auditor = coalesce(p_operator, auth.uid()),
        real_name_reject_reason = case when p_pass then '' else p_reason end,
        verified = p_pass,
        updated_at = now()
    where id = p_user;
  return jsonb_build_object('ok', true);
end;
$$;

-- ===== 3. 权限授予 =====
revoke execute on function submit_real_name(uuid, text, text) from public, anon, authenticated;
grant execute on function submit_real_name(uuid, text, text) to authenticated;

revoke execute on function audit_real_name(uuid, boolean, text, uuid) from public, anon, authenticated;
grant execute on function audit_real_name(uuid, boolean, text, uuid) to authenticated, service_role;

-- ===== 4. 补 grant select 实名状态字段（非敏感，本人/管理员经 RLS 行策略可见） =====
-- id_card_no 敏感不 grant；real_name_status/submit_at/audit_at/reject_reason/id_card_type 非敏感
grant select (real_name_status, real_name_submit_at, real_name_audit_at, real_name_reject_reason, id_card_type, nickname)
  on profiles to authenticated;