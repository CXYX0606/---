create table if not exists college_follows (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  college_id text not null references colleges(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint college_follows_uniq unique (user_id, college_id)
);

create index if not exists idx_college_follows_user on college_follows (user_id, created_at desc);

alter table college_follows enable row level security;

grant select, insert, update, delete on college_follows to authenticated;
grant select, insert, update, delete on college_follows to service_role;

drop policy if exists p_college_follows_own on college_follows;
create policy p_college_follows_own on college_follows for all to authenticated
  using (user_id = auth_uid())
  with check (user_id = auth_uid());
