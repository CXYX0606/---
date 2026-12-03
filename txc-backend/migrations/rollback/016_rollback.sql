-- 016 回滚：删除 auth_users 表（谨慎，会丢失全部认证数据）
drop table if exists auth_users;