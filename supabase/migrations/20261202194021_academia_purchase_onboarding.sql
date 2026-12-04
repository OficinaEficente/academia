begin;

alter table public.academia_entitlements drop constraint academia_entitlements_source_check;
alter table public.academia_entitlements add constraint academia_entitlements_source_check
  check (source in ('pilot', 'wbuy', 'invitation'));

create table public.academia_invitations (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  course_slug text not null references public.academia_courses(slug),
  purpose text not null check (purpose in ('external', 'test')),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  claimed_at timestamptz
);
create index academia_invitations_email_idx on public.academia_invitations (email, course_slug, purpose);
create index academia_wbuy_unclaimed_email_idx on public.academia_wbuy_orders (buyer_email)
  where state = 'paid' and user_id is null;

create table public.academia_invite_delivery (
  email text primary key,
  attempt_id uuid not null,
  attempted_at timestamptz not null,
  sent_at timestamptz
);

alter table public.academia_invitations enable row level security;
alter table public.academia_invite_delivery enable row level security;
revoke all on public.academia_invitations, public.academia_invite_delivery from public, anon, authenticated;
grant select, insert, update on public.academia_invitations, public.academia_invite_delivery to service_role;

create function public.academia_claim_access(p_user_id uuid, p_email text)
returns integer
language plpgsql security invoker set search_path = ''
as $$
declare
  address text := lower(trim(p_email));
  purchase public.academia_wbuy_orders%rowtype;
  claimed integer;
begin
  if p_user_id is null or academia_private.verified_buyer(address) is distinct from p_user_id then
    return 0;
  end if;

  with reserved as (
    update public.academia_invitations
    set claimed_at = now()
    where email = address and claimed_at is null and expires_at > now()
    returning id, course_slug, created_at, expires_at
  )
  insert into public.academia_entitlements (user_id, course_slug, source, source_item_id, granted_at, expires_at)
  select p_user_id, course_slug, 'invitation', id::text, created_at, expires_at from reserved
  on conflict (source, source_item_id, course_slug) do nothing;
  get diagnostics claimed = row_count;

  for purchase in
    select * from public.academia_wbuy_orders o
    where o.buyer_email = address and o.state = 'paid' and o.user_id is null
      and ((o.paid_at at time zone 'UTC') + interval '1 year') at time zone 'UTC' > now()
      and exists (select 1 from public.academia_wbuy_products m where m.product_id = any(o.product_ids))
    order by o.order_id
    for update
  loop
    if public.academia_reconcile_wbuy_order(
      purchase.order_id, address, purchase.state, purchase.product_ids, purchase.updated_at, purchase.paid_at
    ) = 'paid' then
      claimed := claimed + 1;
    end if;
  end loop;
  return claimed;
end;
$$;

create function public.academia_prepare_invitation(
  p_staff_id uuid, p_email text, p_course text, p_purpose text
) returns text
language plpgsql security invoker set search_path = ''
as $$
declare
  address text := lower(trim(p_email));
  learner uuid;
begin
  if not exists (select 1 from public.academia_staff where user_id = p_staff_id) then
    return 'forbidden';
  end if;
  if address is null or length(address) > 254 or address !~ '^[^[:space:]@]+@[^[:space:]@]+$'
    or p_purpose is null or p_purpose not in ('external', 'test')
    or not exists (select 1 from public.academia_courses where slug = p_course and published)
  then return 'invalid'; end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(address || ':' || p_course || ':' || p_purpose, 0));
  if not exists (
    select 1 from public.academia_invitations
    where email = address and course_slug = p_course and purpose = p_purpose and expires_at > now()
  ) then
    insert into public.academia_invitations (email, course_slug, purpose, created_by, expires_at)
    values (address, p_course, p_purpose, p_staff_id, case when p_purpose = 'test' then now() + interval '168 hours'
      else ((now() at time zone 'UTC') + interval '1 year') at time zone 'UTC' end);
  end if;

  learner := academia_private.verified_buyer(address);
  if learner is not null then
    perform public.academia_claim_access(learner, address);
    return 'existing';
  end if;
  return 'new';
end;
$$;

create function public.academia_begin_invite_delivery(p_email text, p_order_id text default null, p_self_service boolean default false)
returns uuid
language plpgsql security invoker set search_path = ''
as $$
declare
  lease uuid;
begin
  if p_order_id is not null and not exists (
    select 1 from public.academia_wbuy_orders o
    where o.order_id = p_order_id and o.buyer_email = p_email and o.user_id is null and o.state = 'paid'
      and ((o.paid_at at time zone 'UTC') + interval '1 year') at time zone 'UTC' > now()
      and exists (select 1 from public.academia_wbuy_products m where m.product_id = any(o.product_ids))
  ) then return null; end if;

  if p_self_service and (
    academia_private.verified_buyer(p_email) is not null or not (
      exists (select 1 from public.academia_invitations i where i.email = p_email and i.claimed_at is null and i.expires_at > now())
      or exists (
        select 1 from public.academia_wbuy_orders o
        where o.buyer_email = p_email and o.user_id is null and o.state = 'paid'
          and ((o.paid_at at time zone 'UTC') + interval '1 year') at time zone 'UTC' > now()
          and exists (select 1 from public.academia_wbuy_products m where m.product_id = any(o.product_ids))
      )
    )
  ) then return null; end if;

  insert into public.academia_invite_delivery (email, attempt_id, attempted_at)
  values (p_email, gen_random_uuid(), now())
  on conflict (email) do update set attempt_id = excluded.attempt_id, attempted_at = excluded.attempted_at
  where public.academia_invite_delivery.attempted_at < now() - interval '2 minutes'
    and (
      public.academia_invite_delivery.sent_at is null
      or public.academia_invite_delivery.sent_at < now() - case when p_order_id is null
        then interval '2 minutes' else interval '24 hours' end
    )
  returning attempt_id into lease;
  return lease;
end;
$$;

create function public.academia_complete_invite_delivery(p_email text, p_attempt_id uuid)
returns void
language sql security invoker set search_path = ''
as $$
  update public.academia_invite_delivery set sent_at = now()
  where email = p_email and attempt_id = p_attempt_id;
$$;

revoke all on function public.academia_prepare_invitation(uuid, text, text, text),
  public.academia_claim_access(uuid, text), public.academia_begin_invite_delivery(text, text, boolean),
  public.academia_complete_invite_delivery(text, uuid) from public, anon, authenticated;
grant execute on function public.academia_prepare_invitation(uuid, text, text, text),
  public.academia_claim_access(uuid, text), public.academia_begin_invite_delivery(text, text, boolean),
  public.academia_complete_invite_delivery(text, uuid) to service_role;
grant select on public.academia_staff, public.academia_courses to service_role;

commit;
