-- Japan Trip Planner, migration 0001 : voyages, participants, invitations
create extension if not exists pgcrypto with schema extensions;

create table public.trips (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80),
  destination text not null default 'Japon',
  start_date date,
  end_date date,
  budget_note text,
  notes text,
  max_participants int not null default 4 check (max_participants between 1 and 8),
  created_by uuid not null default auth.uid() references auth.users on delete cascade,
  created_at timestamptz not null default now(),
  check (start_date is null or end_date is null or end_date >= start_date)
);

create table public.participants (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 40),
  color text not null,
  role text not null default 'member' check (role in ('owner', 'member')),
  joined_at timestamptz not null default now(),
  unique (trip_id, user_id)
);

create table public.invitations (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips on delete cascade,
  token text not null unique default encode(extensions.gen_random_bytes(24), 'hex'),
  created_by uuid not null default auth.uid() references auth.users on delete cascade,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

-- Aides RLS (security definer : évite la récursion des policies)
create function public.is_member(t uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from participants where trip_id = t and user_id = auth.uid());
$$;
create function public.is_owner(t uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from participants where trip_id = t and user_id = auth.uid() and role = 'owner');
$$;

alter table public.trips enable row level security;
alter table public.participants enable row level security;
alter table public.invitations enable row level security;

create policy trips_select on public.trips for select to authenticated using (is_member(id));
create policy trips_update on public.trips for update to authenticated using (is_owner(id)) with check (is_owner(id));
create policy participants_select on public.participants for select to authenticated using (is_member(trip_id));
create policy participants_update_self on public.participants for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy invitations_select on public.invitations for select to authenticated using (is_owner(trip_id));
create policy invitations_update on public.invitations for update to authenticated
  using (is_owner(trip_id)) with check (is_owner(trip_id));
-- Pas de policy insert/delete : créations via les fonctions ci-dessous uniquement.

-- Colonnes modifiables (empêche de s'attribuer le rôle owner)
revoke update on public.participants from authenticated, anon;
grant update (display_name, color) on public.participants to authenticated;
revoke update on public.invitations from authenticated, anon;
grant update (revoked_at) on public.invitations to authenticated;

create function public.create_trip(p_name text, p_destination text, p_start date, p_end date, p_display_name text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if auth.uid() is null then raise exception 'non_authentifie'; end if;
  insert into trips (name, destination, start_date, end_date)
  values (trim(p_name), coalesce(nullif(trim(p_destination), ''), 'Japon'), p_start, p_end)
  returning id into v_id;
  insert into participants (trip_id, user_id, display_name, color, role)
  values (v_id, auth.uid(), trim(p_display_name), '#B91C1C', 'owner');
  return v_id;
end $$;

create function public.create_invitation(p_trip_id uuid, p_hours int default 72)
returns text language plpgsql security definer set search_path = public as $$
declare v_token text;
begin
  if not is_owner(p_trip_id) then raise exception 'reserve_au_createur'; end if;
  insert into invitations (trip_id, expires_at)
  values (p_trip_id, now() + make_interval(hours => least(greatest(p_hours, 1), 168)))
  returning token into v_token;
  return v_token;
end $$;

create function public.join_trip(p_token text, p_display_name text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_trip trips; v_count int;
begin
  if auth.uid() is null then raise exception 'non_authentifie'; end if;
  select t.* into v_trip from invitations i join trips t on t.id = i.trip_id
   where i.token = p_token and i.revoked_at is null and i.expires_at > now()
   for update of t;
  if not found then raise exception 'invitation_invalide'; end if;
  if exists (select 1 from participants where trip_id = v_trip.id and user_id = auth.uid()) then
    return v_trip.id;
  end if;
  select count(*) into v_count from participants where trip_id = v_trip.id;
  if v_count >= v_trip.max_participants then raise exception 'voyage_complet'; end if;
  insert into participants (trip_id, user_id, display_name, color)
  values (v_trip.id, auth.uid(), trim(p_display_name),
          (array['#B91C1C', '#0F766E', '#6D28D9', '#B45309'])[(v_count % 4) + 1]);
  return v_trip.id;
end $$;

revoke execute on function public.create_trip(text, text, date, date, text), public.create_invitation(uuid, int),
  public.join_trip(text, text) from public, anon;
grant execute on function public.create_trip(text, text, date, date, text), public.create_invitation(uuid, int),
  public.join_trip(text, text) to authenticated;

-- Temps réel (respecte les policies RLS)
alter publication supabase_realtime add table public.participants, public.invitations;
