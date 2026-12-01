begin;

create table public.academia_courses (
  slug text primary key check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  title text not null check (length(trim(title)) > 0),
  sales_url text not null check (sales_url like 'https://%'),
  published boolean not null default false
);

create table public.academia_entitlements (
  user_id uuid not null references auth.users(id) on delete cascade,
  course_slug text not null references public.academia_courses(slug),
  source text not null check (source in ('pilot', 'wbuy')),
  source_item_id text not null check (length(trim(source_item_id)) > 0),
  granted_at timestamptz not null default now(),
  revoked_at timestamptz,
  primary key (source, source_item_id, course_slug),
  check (revoked_at is null or revoked_at >= granted_at)
);

create index academia_active_access_idx
  on public.academia_entitlements (user_id, course_slug)
  where revoked_at is null;

create table public.academia_lessons (
  course_slug text not null references public.academia_courses(slug),
  slug text not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  title text not null check (length(trim(title)) > 0),
  safevideo_media_id text not null check (length(trim(safevideo_media_id)) > 0),
  published boolean not null default false,
  primary key (course_slug, slug)
);

alter table public.academia_courses enable row level security;
alter table public.academia_entitlements enable row level security;
alter table public.academia_lessons enable row level security;

revoke all on public.academia_courses, public.academia_entitlements,
  public.academia_lessons from public, anon, authenticated;
grant select on public.academia_courses to anon, authenticated;
grant select on public.academia_entitlements, public.academia_lessons to authenticated;
grant select, insert, update, delete on public.academia_courses,
  public.academia_entitlements, public.academia_lessons to service_role;

create policy academia_published_courses
  on public.academia_courses for select to anon, authenticated
  using (published);

create policy academia_own_active_access
  on public.academia_entitlements for select to authenticated
  using (user_id = (select auth.uid()) and revoked_at is null);

create policy academia_purchased_lessons
  on public.academia_lessons for select to authenticated
  using (
    published
    and exists (
      select 1 from public.academia_courses as course
      where course.slug = academia_lessons.course_slug and course.published
    )
    and exists (
      select 1 from public.academia_entitlements as entitlement
      where entitlement.course_slug = academia_lessons.course_slug
        and entitlement.user_id = (select auth.uid())
        and entitlement.revoked_at is null
    )
  );

insert into public.academia_courses (slug, title, sales_url, published)
values ('palio', 'Família Palio', 'https://palio.oficinaeficiente.com.br/', true);

commit;
