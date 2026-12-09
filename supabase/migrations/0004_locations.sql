-- Migration 0004 : positions des envies et cache des trajets à pied
-- "Position non disponible" = pas de ligne dans locations.
create table public.locations (
  activity_id uuid primary key,
  trip_id uuid not null,
  lat double precision not null check (lat between -90 and 90),
  lon double precision not null check (lon between -180 and 180),
  label text,
  opening_hours text,
  source text not null check (source in ('nominatim', 'manual')),
  status text not null check (status in ('estimated', 'verified')),
  updated_at timestamptz not null default now(),
  foreign key (activity_id, trip_id) references public.activities (id, trip_id) on delete cascade
);
create table public.travel_legs (
  trip_id uuid not null references public.trips on delete cascade,
  key text not null,
  distance_m int not null,
  duration_s int not null,
  source text not null,
  created_at timestamptz not null default now(),
  primary key (trip_id, key)
);
alter table public.locations enable row level security;
alter table public.travel_legs enable row level security;
create policy locations_select on public.locations for select to authenticated using (is_member(trip_id));
create policy locations_write on public.locations for all to authenticated
  using (is_member(trip_id)) with check (is_member(trip_id));
create policy legs_select on public.travel_legs for select to authenticated using (is_member(trip_id));
create policy legs_write on public.travel_legs for all to authenticated
  using (is_member(trip_id)) with check (is_member(trip_id));
alter table public.locations replica identity full;
alter publication supabase_realtime add table public.locations;
