-- Draft. Not applied.
-- Private push endpoints for the installed Orrery.
-- The phone posts a subscription to the server described in
-- apps/dashboard/lib/sense/README.md. That server calls these functions.
-- The table is never part of the public bundle.
-- desk_public_reader, oddsborne_worker, and bandit_worker get nothing.
-- security invoker. search_path is empty.

create table if not exists public.push_subscriptions (
  endpoint text primary key,
  keys jsonb not null,
  created_at timestamptz not null default pg_catalog.now(),
  scopes text[] not null,
  constraint push_subscriptions_endpoint_chk check (
    endpoint ~ '^https://' and char_length(endpoint) between 12 and 4096
  ),
  constraint push_subscriptions_keys_chk check (
    jsonb_typeof(keys) = 'object'
    and jsonb_typeof(keys->'p256dh') = 'string'
    and jsonb_typeof(keys->'auth') = 'string'
    and char_length(keys->>'p256dh') between 1 and 256
    and char_length(keys->>'auth') between 1 and 256
  ),
  constraint push_subscriptions_scopes_chk check (
    cardinality(scopes) >= 1
    and scopes <@ array['fills', 'breaches', 'nightfall']::text[]
  )
);

comment on table public.push_subscriptions is
  'Web Push endpoints for the installed desk. Private. Not in the public bundle. Not granted to desk_public_reader.';

comment on column public.push_subscriptions.scopes is
  'fills, breaches, nightfall. The sender filters on these. An empty list is refused.';

alter table public.push_subscriptions enable row level security;

revoke all on table public.push_subscriptions
  from public, anon, authenticated, desk_public_reader, oddsborne_worker, bandit_worker;

grant select, insert, update, delete on table public.push_subscriptions
  to quantanamo_worker, service_role;

drop policy if exists quantanamo_worker_select on public.push_subscriptions;
create policy quantanamo_worker_select on public.push_subscriptions
  for select to quantanamo_worker
  using (true);

drop policy if exists quantanamo_worker_insert on public.push_subscriptions;
create policy quantanamo_worker_insert on public.push_subscriptions
  for insert to quantanamo_worker
  with check (true);

drop policy if exists quantanamo_worker_update on public.push_subscriptions;
create policy quantanamo_worker_update on public.push_subscriptions
  for update to quantanamo_worker
  using (true)
  with check (true);

drop policy if exists quantanamo_worker_delete on public.push_subscriptions;
create policy quantanamo_worker_delete on public.push_subscriptions
  for delete to quantanamo_worker
  using (true);

create or replace function public.upsert_push_subscription(p jsonb)
returns jsonb
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_endpoint text;
  v_keys jsonb;
  v_scopes text[];
  v_created timestamptz;
begin
  if current_user like '%\_worker' and current_user::text <> 'quantanamo_worker' then
    raise exception 'not_operator' using errcode = '42501';
  end if;
  v_endpoint := btrim(coalesce(p->>'endpoint', ''));
  if v_endpoint !~ '^https://' or char_length(v_endpoint) > 4096 then
    raise exception 'refusal:push: endpoint must be https' using errcode = '22023';
  end if;
  v_keys := p->'keys';
  if jsonb_typeof(v_keys) is distinct from 'object'
     or jsonb_typeof(v_keys->'p256dh') is distinct from 'string'
     or jsonb_typeof(v_keys->'auth') is distinct from 'string'
     or char_length(v_keys->>'p256dh') not between 1 and 256
     or char_length(v_keys->>'auth') not between 1 and 256
  then
    raise exception 'refusal:push: keys must be p256dh and auth' using errcode = '22023';
  end if;
  v_keys := pg_catalog.jsonb_build_object('p256dh', v_keys->>'p256dh', 'auth', v_keys->>'auth');
  if jsonb_typeof(p->'scopes') is distinct from 'array' then
    raise exception 'refusal:push: scopes must be a list' using errcode = '22023';
  end if;
  select coalesce(array_agg(distinct s order by s), '{}'::text[])
    into v_scopes
  from pg_catalog.jsonb_array_elements_text(p->'scopes') as s;
  if v_scopes is null or cardinality(v_scopes) < 1 then
    raise exception 'refusal:push: scopes are required' using errcode = '22023';
  end if;
  if exists (
    select 1 from pg_catalog.unnest(v_scopes) as s
    where s not in ('fills', 'breaches', 'nightfall')
  ) then
    raise exception 'refusal:push: unknown scope' using errcode = '22023';
  end if;
  insert into public.push_subscriptions as row (endpoint, keys, scopes)
  values (v_endpoint, v_keys, v_scopes)
  on conflict (endpoint) do update
    set keys = excluded.keys,
        scopes = excluded.scopes
  returning row.created_at into v_created;
  return pg_catalog.jsonb_build_object(
    'endpoint', v_endpoint,
    'scopes', to_jsonb(v_scopes),
    'created_at', v_created
  );
end;
$$;

comment on function public.upsert_push_subscription(jsonb) is
  'Store or refresh one push endpoint. Keys are not returned. quantanamo_worker and service_role only.';

revoke all on function public.upsert_push_subscription(jsonb) from public;
revoke all on function public.upsert_push_subscription(jsonb)
  from anon, authenticated, desk_public_reader, oddsborne_worker, bandit_worker;
grant execute on function public.upsert_push_subscription(jsonb)
  to quantanamo_worker, service_role;

create or replace function public.delete_push_subscription(p_endpoint text)
returns jsonb
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_endpoint text;
  v_hit text;
begin
  if current_user like '%\_worker' and current_user::text <> 'quantanamo_worker' then
    raise exception 'not_operator' using errcode = '42501';
  end if;
  v_endpoint := btrim(coalesce(p_endpoint, ''));
  if v_endpoint !~ '^https://' then
    raise exception 'refusal:push: endpoint must be https' using errcode = '22023';
  end if;
  delete from public.push_subscriptions
  where endpoint = v_endpoint
  returning endpoint into v_hit;
  return pg_catalog.jsonb_build_object('endpoint', v_endpoint, 'deleted', v_hit is not null);
end;
$$;

comment on function public.delete_push_subscription(text) is
  'Remove one push endpoint. quantanamo_worker and service_role only.';

revoke all on function public.delete_push_subscription(text) from public;
revoke all on function public.delete_push_subscription(text)
  from anon, authenticated, desk_public_reader, oddsborne_worker, bandit_worker;
grant execute on function public.delete_push_subscription(text)
  to quantanamo_worker, service_role;
