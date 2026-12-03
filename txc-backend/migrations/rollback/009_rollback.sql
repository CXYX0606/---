-- 009 回滚：删除登录失败计数函数
drop function if exists login_failure(text, text, int, int);
drop function if exists login_success(text, text);