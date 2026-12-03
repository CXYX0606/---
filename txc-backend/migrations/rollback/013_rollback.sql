-- 013 回滚：恢复学院字典到 5 学院（谨慎，会丢失 col6~col8）
delete from colleges where id in ('col6','col7','col8');
update colleges set name = '计算机学院', icon = '💻' where id = 'col1';
update colleges set name = '经济管理学院', icon = '📊' where id = 'col2';
update colleges set name = '外国语学院', icon = '🌐' where id = 'col3';
update colleges set name = '机械工程学院', icon = '⚙️' where id = 'col4';
update colleges set name = '艺术设计学院', icon = '🎨' where id = 'col5';
alter table colleges drop column if exists "desc";