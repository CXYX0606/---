-- 002 回滚：删除核心表（谨慎，会丢失用户数据）
drop table if exists notification_outbox;
drop table if exists legacy_map;
drop table if exists migration_runs;
drop table if exists feature_flags;
drop table if exists idempotency_keys;
drop table if exists login_attempts;
drop table if exists sessions;
drop table if exists wallets;
drop table if exists profiles;
drop table if exists colleges;