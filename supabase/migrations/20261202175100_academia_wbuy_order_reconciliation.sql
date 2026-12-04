begin;

create schema if not exists academia_private;
revoke all on schema academia_private from public, anon, authenticated;
grant usage on schema academia_private to service_role;

create function academia_private.verified_buyer(p_email text)
returns uuid
language sql stable security definer set search_path = ''
as $$
  select case when count(*) = 1 then (array_agg(id))[1] end
  from auth.users
  where lower(email) = p_email and email_confirmed_at is not null;
$$;
revoke all on function academia_private.verified_buyer(text) from public, anon, authenticated;
grant execute on function academia_private.verified_buyer(text) to service_role;

create table public.academia_wbuy_products (
  product_id text not null check (product_id ~ '^[a-zA-Z0-9_-]{1,80}$'),
  course_slug text not null references public.academia_courses(slug),
  primary key (product_id, course_slug)
);

create table public.academia_wbuy_orders (
  order_id text primary key check (order_id ~ '^[a-zA-Z0-9_-]{1,80}$'),
  buyer_email text not null,
  state text not null check (state in ('pending','paid','revoked')),
  product_ids text[] not null,
  updated_at timestamptz not null,
  paid_at timestamptz,
  user_id uuid references auth.users(id) on delete set null
);

alter table public.academia_wbuy_products enable row level security;
alter table public.academia_wbuy_orders enable row level security;
revoke all on public.academia_wbuy_products, public.academia_wbuy_orders from public, anon, authenticated;
grant select, insert, update on public.academia_wbuy_orders to service_role;
grant select, insert, update, delete on public.academia_wbuy_products to service_role;

insert into public.academia_wbuy_products values ('5994009', 'palio');

create function public.academia_reconcile_wbuy_order(
  p_order_id text,
  p_buyer_email text,
  p_state text,
  p_product_ids text[],
  p_updated_at timestamptz,
  p_paid_at timestamptz default null
)
returns text
language plpgsql security invoker set search_path = ''
as $$
declare
  previous public.academia_wbuy_orders%rowtype;
  buyer_email text := lower(trim(p_buyer_email));
  buyer_id uuid;
  products text[];
begin
  if buyer_email is null or length(buyer_email) > 254 or buyer_email !~ '^[^[:space:]@]+@[^[:space:]@]+$'
    or p_updated_at is null or p_product_ids is null or cardinality(p_product_ids) > 100
    or p_state is null or p_state not in ('pending','paid','revoked')
    or (p_state = 'paid' and (p_paid_at is null or p_paid_at > p_updated_at or p_paid_at > now()))
    or exists (select 1 from unnest(p_product_ids) product where product is null or product !~ '^[a-zA-Z0-9_-]{1,80}$')
  then raise exception 'Invalid verified order snapshot' using errcode = '22023'; end if;

  select coalesce(array_agg(distinct product order by product), array[]::text[])
    into products from unnest(p_product_ids) product;

  insert into public.academia_wbuy_orders (order_id,buyer_email,state,product_ids,updated_at,paid_at)
  values (p_order_id,buyer_email,p_state,products,p_updated_at,p_paid_at)
  on conflict (order_id) do nothing;

  select * into previous from public.academia_wbuy_orders where order_id=p_order_id for update;
  if p_updated_at < previous.updated_at then return 'stale'; end if;
  if buyer_email <> previous.buyer_email
    or (p_updated_at = previous.updated_at and
      (p_state <> previous.state or products <> previous.product_ids or p_paid_at is distinct from previous.paid_at))
  then raise exception 'Order identity or snapshot conflict' using errcode = '22023'; end if;
  if previous.state = 'revoked' and p_state <> 'revoked' then return 'revoked'; end if;
  if previous.state = 'paid' and p_state = 'pending' then return 'paid'; end if;
  if previous.state = 'paid' and p_state = 'paid' and p_paid_at <> previous.paid_at
  then raise exception 'Order payment date changed' using errcode = '22023'; end if;

  buyer_id := coalesce(previous.user_id, academia_private.verified_buyer(buyer_email));
  update public.academia_wbuy_orders
  set state=p_state, product_ids=products, updated_at=p_updated_at, paid_at=p_paid_at,user_id=buyer_id
  where order_id=p_order_id;

  if p_state = 'pending' then return 'pending'; end if;

  update public.academia_entitlements e
  set revoked_at=now()
  where e.source='wbuy' and split_part(e.source_item_id, ':', 1)=p_order_id
    and e.revoked_at is null
    and (p_state='revoked' or not exists (
      select 1 from public.academia_wbuy_products mapping
      where mapping.course_slug=e.course_slug
        and mapping.product_id=split_part(e.source_item_id, ':', 2)
        and mapping.product_id=any(products)
    ));

  if p_state = 'revoked' then return 'revoked'; end if;
  if not exists (select 1 from public.academia_wbuy_products where product_id=any(products))
  then return 'unmapped'; end if;
  if buyer_id is null then return 'awaiting_account'; end if;

  insert into public.academia_entitlements (user_id, course_slug, source, source_item_id, granted_at)
  select buyer_id, course_slug, 'wbuy', p_order_id || ':' || product_id, p_paid_at
  from public.academia_wbuy_products where product_id=any(products)
  on conflict (source, source_item_id, course_slug) do nothing;
  return 'paid';
end;
$$;

revoke all on function public.academia_reconcile_wbuy_order(text,text,text,text[],timestamptz,timestamptz)
  from public, anon, authenticated;
grant execute on function public.academia_reconcile_wbuy_order(text,text,text,text[],timestamptz,timestamptz) to service_role;

commit;
