-- 007 回滚：删除钱包函数
drop function if exists wallet_apply(uuid, numeric);
drop function if exists wallet_freeze(uuid, numeric);
drop function if exists wallet_unfreeze(uuid, numeric, boolean);
drop function if exists wallet_transfer(uuid, uuid, numeric, text, text);