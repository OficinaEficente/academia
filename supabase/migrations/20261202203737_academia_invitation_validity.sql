begin;

create or replace function public.academia_claim_access(p_user_id uuid, p_email text)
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

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('academia_invitation:' || address, 0));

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
  p_staff_id uuid, p_email text, p_course text, p_purpose text,
  p_period text, p_expires_on date
) returns text
language plpgsql security invoker set search_path = ''
as $$
declare
  address text := lower(trim(p_email));
  learner uuid;
  invitation public.academia_invitations%rowtype;
  start_at timestamptz;
  end_at timestamptz;
begin
  if not exists (select 1 from public.academia_staff where user_id = p_staff_id) then
    return 'forbidden';
  end if;
  if address is null or length(address) > 254 or address !~ '^[^[:space:]@]+@[^[:space:]@]+$'
    or p_purpose is null or p_purpose not in ('external', 'test')
    or not exists (select 1 from public.academia_courses where slug = p_course and published)
  then return 'invalid'; end if;

  if (p_period is not null and p_period not in ('week', 'month', 'quarter', 'year', 'date'))
    or ((p_period is not distinct from 'date') <> (p_expires_on is not null))
  then return 'invalid_expiry'; end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('academia_invitation:' || address, 0));
  select i.* into invitation
  from public.academia_invitations i
  where i.email = address and i.course_slug = p_course and i.purpose = p_purpose and i.expires_at > now()
  order by i.created_at desc, i.id
  limit 1 for update;

  start_at := coalesce(invitation.created_at, now());
  if p_period is null and invitation.id is not null then
    end_at := invitation.expires_at;
  else
    end_at := case coalesce(p_period, case when p_purpose = 'test' then 'week' else 'year' end)
      when 'week' then start_at + interval '168 hours'
      when 'month' then start_at + interval '720 hours'
      when 'quarter' then start_at + interval '2160 hours'
      when 'year' then ((start_at at time zone 'UTC') + interval '1 year') at time zone 'UTC'
      when 'date' then (p_expires_on + 1)::timestamp at time zone 'America/Sao_Paulo'
    end;
  end if;
  if end_at is null or end_at <= now() then return 'invalid_expiry'; end if;

  if invitation.id is null then
    insert into public.academia_invitations (email, course_slug, purpose, created_by, created_at, expires_at)
    values (address, p_course, p_purpose, p_staff_id, start_at, end_at);
  elsif end_at <> invitation.expires_at then
    update public.academia_invitations set expires_at = end_at where id = invitation.id;
    update public.academia_entitlements set expires_at = end_at
    where source = 'invitation' and source_item_id = invitation.id::text and revoked_at is null;
  end if;

  learner := academia_private.verified_buyer(address);
  if learner is not null then
    perform public.academia_claim_access(learner, address);
    return 'existing';
  end if;
  return 'new';
end;
$$;

create or replace function public.academia_prepare_invitation(
  p_staff_id uuid, p_email text, p_course text, p_purpose text
) returns text
language sql security invoker set search_path = ''
as $$
  select public.academia_prepare_invitation(p_staff_id, p_email, p_course, p_purpose, null, null);
$$;

revoke all on function public.academia_prepare_invitation(uuid, text, text, text, text, date) from public, anon, authenticated;
grant execute on function public.academia_prepare_invitation(uuid, text, text, text, text, date) to service_role;

commit;
