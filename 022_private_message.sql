create table if not exists dm_conversations (
  id uuid primary key default gen_random_uuid(),
  user_a_id uuid not null references profiles(id) on delete cascade,
  user_b_id uuid not null references profiles(id) on delete cascade,
  last_message text not null default '',
  last_message_type text not null default 'text',
  last_message_at timestamptz,
  last_sender_id uuid references profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint dm_conversations_no_self_chk check (user_a_id <> user_b_id),
  constraint dm_conversations_order_chk check (user_a_id < user_b_id),
  constraint dm_conversations_pair_uniq unique (user_a_id, user_b_id)
);

create table if not exists dm_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references dm_conversations(id) on delete cascade,
  sender_id uuid not null references profiles(id) on delete cascade,
  receiver_id uuid not null references profiles(id) on delete cascade,
  msg_type text not null default 'text',
  content text not null,
  is_read boolean not null default false,
  read_at timestamptz,
  counted_for_limit boolean not null default false,
  created_at timestamptz not null default now(),
  constraint dm_messages_type_chk check (msg_type in ('text', 'image')),
  constraint dm_messages_content_chk check (length(content) between 1 and 800000),
  constraint dm_messages_no_self_chk check (sender_id <> receiver_id)
);

create index if not exists idx_dm_messages_conv_time on dm_messages (conversation_id, created_at desc, id desc);
create index if not exists idx_dm_messages_unread on dm_messages (receiver_id, conversation_id) where is_read = false;
create index if not exists idx_dm_messages_limit on dm_messages (conversation_id, sender_id) where counted_for_limit;
create index if not exists idx_dm_conversations_user_a on dm_conversations (user_a_id, last_message_at desc);
create index if not exists idx_dm_conversations_user_b on dm_conversations (user_b_id, last_message_at desc);

alter table notifications add column if not exists dm_conversation_id uuid;

create index if not exists idx_notifications_dm on notifications (user_id, dm_conversation_id);

do $$ begin
  execute 'alter type notification_type add value if not exists ''私信''';
exception when others then null; end $$;
