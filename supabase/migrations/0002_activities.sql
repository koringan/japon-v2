-- Migration 0002 : activités, votes, commentaires
alter table public.participants add unique (id, trip_id);

create function public.my_participant(t uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select id from participants where trip_id = t and user_id = auth.uid();
$$;

create table public.activities (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips on delete cascade,
  author_id uuid not null,
  name text not null check (char_length(name) between 1 and 120),
  description text check (char_length(description) <= 2000),
  city text check (char_length(city) <= 80),
  place text check (char_length(place) <= 200),
  category text not null check (category in ('culture','gastronomie','shopping','nature','loisirs','musees','monuments','insolite','nocturne','excursions')),
  duration_min int check (duration_min > 0),
  budget_eur numeric(8,2) check (budget_eur >= 0),
  url text check (url ~* '^https?://'),
  status text not null default 'proposed' check (status in ('proposed','kept','confirmed','booked','optional')),
  created_at timestamptz not null default now(),
  unique (id, trip_id),
  foreign key (author_id, trip_id) references public.participants (id, trip_id) on delete cascade
);

-- Priorité personnelle de chaque participant (l'auteur vote à la création)
create table public.votes (
  activity_id uuid not null,
  participant_id uuid not null,
  trip_id uuid not null,
  priority text not null check (priority in ('essential','high','optional','no')),
  updated_at timestamptz not null default now(),
  primary key (activity_id, participant_id),
  foreign key (activity_id, trip_id) references public.activities (id, trip_id) on delete cascade,
  foreign key (participant_id, trip_id) references public.participants (id, trip_id) on delete cascade
);

create table public.comments (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null,
  activity_id uuid not null,
  author_id uuid not null,
  body text not null check (char_length(body) between 1 and 1000),
  created_at timestamptz not null default now(),
  foreign key (activity_id, trip_id) references public.activities (id, trip_id) on delete cascade,
  foreign key (author_id, trip_id) references public.participants (id, trip_id) on delete cascade
);

alter table public.activities enable row level security;
alter table public.votes enable row level security;
alter table public.comments enable row level security;

create policy activities_select on public.activities for select to authenticated using (is_member(trip_id));
create policy activities_update on public.activities for update to authenticated
  using (author_id = my_participant(trip_id) or is_owner(trip_id))
  with check (author_id = my_participant(trip_id) or is_owner(trip_id));
create policy activities_delete on public.activities for delete to authenticated
  using (author_id = my_participant(trip_id) or is_owner(trip_id));
create policy votes_select on public.votes for select to authenticated using (is_member(trip_id));
create policy votes_write on public.votes for all to authenticated
  using (participant_id = my_participant(trip_id)) with check (participant_id = my_participant(trip_id));
create policy comments_select on public.comments for select to authenticated using (is_member(trip_id));
create policy comments_insert on public.comments for insert to authenticated with check (author_id = my_participant(trip_id));
create policy comments_delete on public.comments for delete to authenticated
  using (author_id = my_participant(trip_id) or is_owner(trip_id));
-- Pas de policy insert sur activities : création via add_activity() uniquement.

revoke update on public.activities from authenticated, anon;
grant update (name, description, city, place, category, duration_min, budget_eur, url, status) on public.activities to authenticated;

create function public.add_activity(p_trip_id uuid, p_name text, p_description text, p_city text, p_place text,
  p_category text, p_duration_min int, p_budget_eur numeric, p_url text, p_priority text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_me uuid := my_participant(p_trip_id); v_id uuid;
begin
  if v_me is null then raise exception 'non_membre'; end if;
  insert into activities (trip_id, author_id, name, description, city, place, category, duration_min, budget_eur, url)
  values (p_trip_id, v_me, trim(p_name), nullif(trim(p_description), ''), nullif(trim(p_city), ''),
          nullif(trim(p_place), ''), p_category, p_duration_min, p_budget_eur, nullif(trim(p_url), ''))
  returning id into v_id;
  insert into votes (trip_id, activity_id, participant_id, priority) values (p_trip_id, v_id, v_me, p_priority);
  return v_id;
end $$;

revoke execute on function public.add_activity(uuid, text, text, text, text, text, int, numeric, text, text) from public, anon;
grant execute on function public.add_activity(uuid, text, text, text, text, text, int, numeric, text, text) to authenticated;

alter table public.activities replica identity full;
alter table public.votes replica identity full;
alter table public.comments replica identity full;
alter publication supabase_realtime add table public.activities, public.votes, public.comments;
