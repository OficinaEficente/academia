begin;

create table public.academia_progress (
  user_id uuid not null references auth.users(id) on delete cascade,
  course_slug text not null,
  lesson_slug text not null,
  completed boolean not null default false,
  opened_at timestamptz not null default now(),
  primary key (user_id, course_slug, lesson_slug),
  foreign key (course_slug, lesson_slug)
    references public.academia_lessons (course_slug, slug)
);

alter table public.academia_progress enable row level security;
revoke all on public.academia_progress from public, anon, authenticated;
grant select, insert, update on public.academia_progress to authenticated;

create policy academia_own_course_progress
  on public.academia_progress for all to authenticated
  using (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.academia_entitlements grant_item
      where grant_item.user_id = (select auth.uid())
        and grant_item.course_slug = academia_progress.course_slug
        and grant_item.revoked_at is null
    )
    and exists (
      select 1 from public.academia_lessons lesson
      join public.academia_courses course on course.slug = lesson.course_slug
      where lesson.course_slug = academia_progress.course_slug
        and lesson.slug = academia_progress.lesson_slug
        and lesson.published and course.published
    )
  );

create function public.academia_record_progress(
  p_course_slug text, p_lesson_slug text, p_completed boolean default null
)
returns void
language sql
security invoker
set search_path = ''
as $$
  insert into public.academia_progress (user_id, course_slug, lesson_slug, completed)
  values (auth.uid(), p_course_slug, p_lesson_slug, coalesce(p_completed, false))
  on conflict (user_id, course_slug, lesson_slug) do update
  set opened_at = now(),
      completed = coalesce(p_completed, public.academia_progress.completed);
$$;

revoke all on function public.academia_record_progress(text, text, boolean) from public, anon, authenticated;
grant execute on function public.academia_record_progress(text, text, boolean) to authenticated;

commit;
