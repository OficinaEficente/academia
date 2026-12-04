begin;

alter table public.academia_entitlements add column expires_at timestamptz;
update public.academia_entitlements
set expires_at = ((granted_at at time zone 'UTC') + interval '1 year') at time zone 'UTC';
alter table public.academia_entitlements
  alter column expires_at set not null,
  add constraint academia_entitlement_expiration check (expires_at > granted_at);

create function public.academia_set_entitlement_expiration()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.expires_at is null then
    new.expires_at := ((new.granted_at at time zone 'UTC') + interval '1 year') at time zone 'UTC';
  end if;
  return new;
end;
$$;
revoke all on function public.academia_set_entitlement_expiration() from public, anon, authenticated;

create trigger academia_entitlement_expiration_default
before insert on public.academia_entitlements
for each row execute function public.academia_set_entitlement_expiration();

alter policy academia_purchased_lessons on public.academia_lessons
using (
  published
  and exists (
    select 1 from public.academia_courses course
    where course.slug = academia_lessons.course_slug and course.published
  )
  and exists (
    select 1 from public.academia_entitlements entitlement
    where entitlement.course_slug = academia_lessons.course_slug
      and entitlement.user_id = (select auth.uid())
      and entitlement.revoked_at is null
      and entitlement.granted_at <= now() and entitlement.expires_at > now()
  )
);

alter policy academia_own_course_progress on public.academia_progress
using (
  user_id = (select auth.uid())
  and exists (
    select 1 from public.academia_entitlements grant_item
    where grant_item.user_id = (select auth.uid())
      and grant_item.course_slug = academia_progress.course_slug
      and grant_item.revoked_at is null
      and grant_item.granted_at <= now() and grant_item.expires_at > now()
  )
  and exists (
    select 1 from public.academia_lessons lesson
    join public.academia_courses course on course.slug = lesson.course_slug
    where lesson.course_slug = academia_progress.course_slug
      and lesson.slug = academia_progress.lesson_slug
      and lesson.published and course.published
  )
);

create view public.academia_my_course_access with (security_invoker = true) as
select entitlement.course_slug,
       bool_or(entitlement.expires_at > now()) as active,
       max(entitlement.expires_at) as expires_at
from public.academia_entitlements entitlement
join public.academia_courses course on course.slug = entitlement.course_slug
where course.published and entitlement.user_id = (select auth.uid())
  and entitlement.revoked_at is null and entitlement.granted_at <= now()
group by entitlement.course_slug;
revoke all on public.academia_my_course_access from public, anon, authenticated;
grant select on public.academia_my_course_access to authenticated;

commit;
