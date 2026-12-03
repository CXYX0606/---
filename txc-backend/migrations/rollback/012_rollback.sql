-- 012 回滚：删除 credit_config 与扩展列
drop table if exists credit_config;
delete from credit_rules where code in (
  'ORDER_TIMEOUT','NO_REVIEW','FAKE_GOODS','REFUND_FRAUD','REAL_NAME_FAKE',
  'GOOD_REVIEW','ORDER_DONE','CONTINUOUS_GOOD','POST_FEATURED','POST_DELETED',
  'AD_SPAM','GOODS_SHIPPED','PRICE_FRAUD','BUYER_NO_CONFIRM','APPEAL_SUCCESS','NO_VIOLATION_30D'
);
alter table credit_rules drop column if exists delta;
alter table credit_rules drop column if exists scene;
alter table credit_rules drop column if exists description;