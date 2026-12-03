-- 014 回滚：撤销 service_role 授权（谨慎，会影响后续操作）
revoke select, insert, update, delete on all tables in schema public from service_role;
revoke select, insert, update, delete on all tables in schema public from anon;
revoke select, insert, update, delete on all tables in schema public from authenticated;