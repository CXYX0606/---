-- seeds/creditConfig.sql —— credit_config 单行配置（幂等）

insert into credit_config (id, initial, min_val, max_val, excellent, good, warn_threshold, low_threshold, recover_streak, no_review_days)
values (1, 100, 0, 100, 85, 60, 60, 40, 3, 7)
on conflict (id) do update set
  initial = excluded.initial,
  min_val = excluded.min_val,
  max_val = excluded.max_val,
  excellent = excluded.excellent,
  good = excluded.good,
  warn_threshold = excluded.warn_threshold,
  low_threshold = excluded.low_threshold,
  recover_streak = excluded.recover_streak,
  no_review_days = excluded.no_review_days;