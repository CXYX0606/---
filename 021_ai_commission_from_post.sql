alter table commissions add column if not exists source_post_id uuid;
create index if not exists idx_commissions_source_post_id on commissions (source_post_id);
