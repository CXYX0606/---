-- 003 回滚：删除业务领域表（谨慎，会丢失业务数据）
drop table if exists ai_knowledge;
drop table if exists audit_logs;
drop table if exists reports;
drop table if exists reviews;
drop table if exists transactions;
drop table if exists notifications;
drop table if exists messages;
drop table if exists wants;
drop table if exists goods;
drop table if exists bids;
drop table if exists commissions;
drop table if exists follows;
drop table if exists collections;
drop table if exists likes;
drop table if exists comments;
drop table if exists posts;