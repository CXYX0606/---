-- 006 脱敏视图与匿名裁剪视图（等价原 20261127000600）
-- 改写点：auth.uid() → auth_uid()，is_admin() 保留

create or replace view public_profiles as
select
  p.id,
  p.name,
  mask_sid(p.sid) as sid,
  mask_phone(p.phone) as phone,
  p.class_name,
  p.college_id,
  p.verified,
  p.credit,
  p.bio,
  p.avatar_url,
  p.created_at
from profiles p
where p.role <> 'admin';

grant select on public_profiles to anon, authenticated;

create or replace view post_feed as
select
  p.id,
  case
    when p.anonymous and not (p.author_id = auth_uid() or is_admin()) then null
    else p.author_id
  end as author_id,
  case
    when p.anonymous and not (p.author_id = auth_uid() or is_admin()) then '匿名用户'
    else coalesce(pr.name, '已注销用户')
  end as author_name,
  case
    when p.anonymous and not (p.author_id = auth_uid() or is_admin()) then null
    else pr.avatar_url
  end as author_avatar,
  p.title,
  p.content,
  p.tags,
  p.college_id,
  p.images,
  p.anonymous,
  p.is_notice,
  p.like_count,
  p.collect_count,
  p.comment_count,
  p.report_count,
  p.status,
  p.created_at,
  p.updated_at
from posts p
left join profiles pr on pr.id = p.author_id
where p.status = 'active' or p.author_id = auth_uid() or is_admin();

grant select on post_feed to anon, authenticated;

create or replace view goods_public as
select
  g.id,
  g.order_no,
  g.seller_id,
  g.title,
  g.description,
  g.category,
  g.quality,
  g.price,
  g.origin,
  g.location,
  case
    when g.seller_id = auth_uid() or g.buyer_id = auth_uid() or is_admin() then g.contact
    else null
  end as contact,
  g.bargainable,
  g.status,
  g.buyer_id,
  g.sold_at,
  g.collect_count,
  g.images,
  g.created_at,
  g.updated_at
from goods g;

grant select on goods_public to anon, authenticated;