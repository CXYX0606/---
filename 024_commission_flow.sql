create table if not exists commission_submissions (
  id uuid primary key default gen_random_uuid(),
  commission_id uuid not null references commissions(id) on delete cascade,
  submitter_id uuid not null references profiles(id) on delete cascade,
  proof_text text not null default '' check (length(proof_text) <= 1000),
  proof_images jsonb not null default '[]'::jsonb check (jsonb_typeof(proof_images) = 'array'),
  status text not null default '待核验' check (status in ('待核验', '已通过', '已驳回')),
  reject_reason text not null default '' check (length(reject_reason) <= 500),
  reviewed_by uuid references profiles(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_commission_submissions_comm on commission_submissions (commission_id, created_at desc);
create index if not exists idx_commission_submissions_status on commission_submissions (status, created_at desc);

create table if not exists commission_cancel_requests (
  id uuid primary key default gen_random_uuid(),
  commission_id uuid not null references commissions(id) on delete cascade,
  requester_id uuid not null references profiles(id) on delete cascade,
  reason text not null default '' check (length(reason) <= 500),
  status text not null default '待处理' check (status in ('待处理', '已同意', '已拒绝', '已撤销')),
  responder_id uuid references profiles(id) on delete set null,
  respond_note text not null default '' check (length(respond_note) <= 500),
  responded_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_commission_cancel_comm on commission_cancel_requests (commission_id, created_at desc);
create unique index if not exists uq_commission_cancel_pending on commission_cancel_requests (commission_id) where status = '待处理';

create table if not exists commission_arbitrations (
  id uuid primary key default gen_random_uuid(),
  commission_id uuid not null references commissions(id) on delete cascade,
  applicant_id uuid not null references profiles(id) on delete cascade,
  reason text not null default '' check (length(reason) <= 1000),
  status text not null default '待处理' check (status in ('待处理', '已判定')),
  result text not null default '' check (result in ('', '确认完成', '取消订单')),
  decision_note text not null default '' check (length(decision_note) <= 1000),
  admin_id uuid references profiles(id) on delete set null,
  decided_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_commission_arb_comm on commission_arbitrations (commission_id, created_at desc);
create index if not exists idx_commission_arb_status on commission_arbitrations (status, created_at desc);
create unique index if not exists uq_commission_arb_pending on commission_arbitrations (commission_id) where status = '待处理';

alter table commissions add column if not exists dm_conversation_id uuid;
create index if not exists idx_commissions_dm_conv on commissions (dm_conversation_id);
