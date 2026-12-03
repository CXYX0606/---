-- 011 回滚：删除实名/信用扩展
drop table if exists credit_logs;
drop table if exists credit_rules;
alter table commissions drop column if exists cancel_reason;
alter table commissions drop column if exists cancel_by;
alter table commissions drop column if exists cancel_penalized;
alter table reports drop column if exists verify_status;
alter table reports drop column if exists verify_reason;
alter table reports drop column if exists penalized;
alter table profiles drop column if exists nickname;
alter table profiles drop column if exists id_card_type;
alter table profiles drop column if exists id_card_no;
alter table profiles drop column if exists real_name_status;
alter table profiles drop column if exists real_name_submit_at;
alter table profiles drop column if exists real_name_audit_at;
alter table profiles drop column if exists real_name_auditor;
alter table profiles drop column if exists real_name_reject_reason;
alter table profiles drop column if exists nickname_updated_at;