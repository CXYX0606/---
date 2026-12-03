-- 008 回滚：删除注册事务函数
drop function if exists register_profile_and_wallet(uuid, text, text, text, text, text);