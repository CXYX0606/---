-- 001 回滚：删除枚举与公共函数
drop function if exists attach_updated_at(text);
drop function if exists mask_sid(text);
drop function if exists mask_phone(text);
drop function if exists now_ms();
drop function if exists set_updated_at();
drop type if exists target_type;
drop type if exists report_status;
drop type if exists transaction_type;
drop type if exists notification_type;
drop type if exists want_status;
drop type if exists goods_status;
drop type if exists bid_status;
drop type if exists commission_status;
drop type if exists user_role;