-- Goyal Enterprises Inventory: run once in the Supabase SQL Editor. Safe to run again.
-- Only the app's server (secret key) can reach this data. Row level security is on with no
-- policies, so the public key can read and write nothing.

create table if not exists public.inventory (
  id smallint primary key check (id = 1),
  data json not null,
  revision bigint not null
);
create table if not exists public.restore_points (
  revision bigint primary key,
  data json not null,
  saved_at timestamptz not null default now()
);

alter table public.inventory enable row level security;
alter table public.restore_points enable row level security;
revoke all on public.inventory, public.restore_points from public, anon, authenticated;
grant select, insert, update, delete on public.inventory, public.restore_points to service_role;

-- Returns {data, revision}. Creates the first version from p_seed if the table is empty.
create or replace function public.load_inventory(p_seed json default null)
returns json language plpgsql set search_path = '' as $$
begin
  if p_seed is not null then
    insert into public.inventory (id, data, revision) values (1, p_seed, 1) on conflict (id) do nothing;
  end if;
  return (select json_build_object('data', data, 'revision', revision) from public.inventory where id = 1);
end $$;

-- Saves only if p_revision is still current; returns the new revision, or null on conflict.
-- Keeps the replaced version: the last 50 saves, plus the last one of each day for 90 days.
create or replace function public.save_inventory(p_data json, p_revision bigint)
returns bigint language plpgsql set search_path = '' as $$
declare
  previous json;
begin
  select data into previous from public.inventory where id = 1 and revision = p_revision for update;
  if not found then
    return null;
  end if;
  insert into public.restore_points (revision, data) values (p_revision, previous)
    on conflict (revision) do update set data = excluded.data, saved_at = now();
  update public.inventory set data = p_data, revision = p_revision + 1 where id = 1;
  delete from public.restore_points old
  where old.revision <= p_revision - 50
    and (
      old.saved_at < now() - interval '90 days'
      or exists (
        select 1 from public.restore_points newer
        where newer.revision > old.revision
          and (newer.saved_at at time zone 'Asia/Kolkata')::date = (old.saved_at at time zone 'Asia/Kolkata')::date
      )
    );
  return p_revision + 1;
end $$;

create or replace function public.list_restore_points()
returns json language sql stable set search_path = '' as $$
  select coalesce(json_agg(json_build_object(
    'revision', revision,
    'savedAt', saved_at,
    'type', data -> 'history' -> 0 ->> 'type',
    'item', data -> 'history' -> 0 ->> 'item'
  ) order by revision desc), '[]'::json)
  from public.restore_points;
$$;

create or replace function public.read_restore_point(p_revision bigint)
returns json language sql stable set search_path = '' as $$
  select data from public.restore_points where revision = p_revision;
$$;

revoke execute on function
  public.load_inventory(json),
  public.save_inventory(json, bigint),
  public.list_restore_points(),
  public.read_restore_point(bigint)
from public, anon, authenticated;
grant execute on function
  public.load_inventory(json),
  public.save_inventory(json, bigint),
  public.list_restore_points(),
  public.read_restore_point(bigint)
to service_role;
