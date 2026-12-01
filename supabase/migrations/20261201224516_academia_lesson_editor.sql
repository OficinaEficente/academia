begin;

alter table public.academia_lessons
  alter column safevideo_media_id drop not null,
  add column body text not null default '',
  add column position integer not null default 0 check (position >= 0);

create table public.academia_staff (
  user_id uuid primary key references auth.users(id) on delete cascade
);

create table public.academia_lesson_materials (
  id uuid primary key default gen_random_uuid(),
  course_slug text not null,
  lesson_slug text not null,
  filename text not null check (length(trim(filename)) between 1 and 255),
  object_path text not null unique,
  created_at timestamptz not null default now(),
  foreign key (course_slug, lesson_slug)
    references public.academia_lessons (course_slug, slug),
  check (object_path like course_slug || '/' || lesson_slug || '/%')
);

create index academia_lesson_materials_lesson_idx
  on public.academia_lesson_materials (course_slug, lesson_slug, created_at);

alter table public.academia_staff enable row level security;
alter table public.academia_lesson_materials enable row level security;
revoke all on public.academia_staff, public.academia_lesson_materials
  from public, anon, authenticated;
grant select on public.academia_staff to authenticated;
grant select, insert, delete on public.academia_lesson_materials to authenticated;
grant select, insert, update, delete on public.academia_staff, public.academia_lesson_materials to service_role;
grant insert, update on public.academia_lessons to authenticated;

create policy academia_staff_self
  on public.academia_staff for select to authenticated
  using (user_id = (select auth.uid()));

create policy academia_staff_courses_read
  on public.academia_courses for select to authenticated
  using (exists (select 1 from public.academia_staff where user_id = (select auth.uid())));

create policy academia_staff_lessons_read
  on public.academia_lessons for select to authenticated
  using (exists (select 1 from public.academia_staff where user_id = (select auth.uid())));

create policy academia_staff_lessons_insert
  on public.academia_lessons for insert to authenticated
  with check (exists (select 1 from public.academia_staff where user_id = (select auth.uid())));

create policy academia_staff_lessons_update
  on public.academia_lessons for update to authenticated
  using (exists (select 1 from public.academia_staff where user_id = (select auth.uid())))
  with check (exists (select 1 from public.academia_staff where user_id = (select auth.uid())));

create policy academia_materials_access
  on public.academia_lesson_materials for select to authenticated
  using (exists (
    select 1 from public.academia_lessons lesson
    where lesson.course_slug = academia_lesson_materials.course_slug
      and lesson.slug = academia_lesson_materials.lesson_slug
  ));

create policy academia_staff_materials_insert
  on public.academia_lesson_materials for insert to authenticated
  with check (exists (select 1 from public.academia_staff where user_id = (select auth.uid())));

create policy academia_staff_materials_unlink
  on public.academia_lesson_materials for delete to authenticated
  using (exists (select 1 from public.academia_staff where user_id = (select auth.uid())));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'academia-materiais', 'academia-materiais', false, 26214400,
  array[
    'application/pdf', 'application/zip', 'application/x-zip-compressed', 'text/plain',
    'image/jpeg', 'image/png',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation'
  ]
);

create policy academia_storage_upload
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'academia-materiais'
    and exists (select 1 from public.academia_staff where user_id = (select auth.uid()))
    and exists (
      select 1 from public.academia_lessons lesson
      where lesson.course_slug = split_part(name, '/', 1)
        and lesson.slug = split_part(name, '/', 2)
    )
  );

create policy academia_storage_download
  on storage.objects for select to authenticated
  using (
    bucket_id = 'academia-materiais'
    and exists (
      select 1 from public.academia_lesson_materials material
      where material.object_path = name
    )
  );

commit;
