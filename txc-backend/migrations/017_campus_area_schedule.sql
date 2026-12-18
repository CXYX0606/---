-- 017 校园区域 + 急单 + 课表匹配
-- 可重复执行（幂等）：add column if not exists / create table if not exists / create index if not exists / drop policy if exists
-- 执行顺序：在 016→001→…→015 全部完成之后执行本文件；也可单独粘到 CloudBase SQL 窗口执行
-- 说明：后端部署不会自动执行迁移，必须先手工执行本 SQL，再重新部署后端

-- ===== 1. 委托增加区域与急单字段 =====
alter table commissions add column if not exists pickup_area text not null default '';
alter table commissions add column if not exists pickup_detail text not null default '';
alter table commissions add column if not exists dropoff_area text not null default '';
alter table commissions add column if not exists dropoff_detail text not null default '';
alter table commissions add column if not exists urgent boolean not null default false;

create index if not exists idx_commissions_urgent_status
  on commissions (urgent, status, deadline);
create index if not exists idx_commissions_area
  on commissions (pickup_area, dropoff_area);

-- ===== 2. 学生课表设置（每人一行） =====
create table if not exists student_schedules (
  user_id uuid primary key references profiles(id) on delete cascade,
  semester_start date,
  accept_mode text not null default 'auto',
  home_area text not null default '',
  timetable_image_url text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint student_schedules_mode_chk check (accept_mode in ('auto', 'available', 'dnd'))
);

-- ===== 3. 课表课程 =====
create table if not exists schedule_courses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  name text not null,
  weekday smallint not null check (weekday between 1 and 7),
  start_time time not null,
  end_time time not null,
  location_area text not null default '',
  location_detail text not null default '',
  start_week smallint not null default 1 check (start_week between 1 and 30),
  end_week smallint not null default 16 check (end_week between 1 and 30),
  source text not null default 'manual',
  created_at timestamptz not null default now(),
  constraint schedule_courses_time_chk check (end_time > start_time),
  constraint schedule_courses_week_chk check (end_week >= start_week),
  constraint schedule_courses_source_chk check (source in ('manual', 'csv', 'ics'))
);

create index if not exists idx_schedule_courses_user_weekday
  on schedule_courses (user_id, weekday, start_time);

-- ===== 4. RLS：仅本人可读写自己的课表 =====
alter table student_schedules enable row level security;
alter table schedule_courses enable row level security;

grant select, insert, update, delete on student_schedules to authenticated;
grant select, insert, update, delete on schedule_courses to authenticated;
grant select, insert, update, delete on student_schedules to service_role;
grant select, insert, update, delete on schedule_courses to service_role;

drop policy if exists p_student_schedules_own on student_schedules;
create policy p_student_schedules_own on student_schedules for all to authenticated
  using (user_id = auth_uid())
  with check (user_id = auth_uid());

drop policy if exists p_schedule_courses_own on schedule_courses;
create policy p_schedule_courses_own on schedule_courses for all to authenticated
  using (user_id = auth_uid())
  with check (user_id = auth_uid());

-- ===== 5. 注释 =====
comment on column commissions.pickup_area is '取件地点区域编码，如 C1/A3/CT-E/SP-W/GATE-MAIN';
comment on column commissions.dropoff_area is '送达地点区域编码，同上';
comment on column commissions.urgent is '急单：可被一键直接接单，不走申请流程';
comment on column student_schedules.accept_mode is '接单状态：auto=自动跟随课表 / available=我现在有空 / dnd=今天别打扰';
comment on column student_schedules.home_area is '常用区域，用于委托列表同区域优先排序';
comment on column schedule_courses.location_area is '上课教学楼区域编码，用于下课前顺路推荐';
