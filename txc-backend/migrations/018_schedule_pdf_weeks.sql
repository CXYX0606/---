alter table schedule_courses add column if not exists weeks text not null default '';
alter table schedule_courses drop constraint if exists schedule_courses_source_chk;
alter table schedule_courses add constraint schedule_courses_source_chk check (source in ('manual', 'csv', 'ics', 'pdf'));
