drop policy if exists p_student_schedules_own on student_schedules;
drop policy if exists p_schedule_courses_own on schedule_courses;
alter table if exists student_schedules disable row level security;
alter table if exists schedule_courses disable row level security;
