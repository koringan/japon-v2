-- Migration 0003 : programme (versions immuables) et historique IA
create table public.itinerary_versions (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips on delete cascade,
  version_no int not null,
  label text,
  source text not null check (source in ('ai', 'manual', 'restore')),
  summary jsonb not null default '{}',
  created_by uuid,
  created_at timestamptz not null default now(),
  unique (trip_id, version_no),
  unique (id, trip_id),
  foreign key (created_by, trip_id) references public.participants (id, trip_id)
);
create table public.itinerary_days (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null,
  version_id uuid not null,
  day_date date not null,
  city text,
  notes text,
  unique (id, trip_id),
  foreign key (version_id, trip_id) references public.itinerary_versions (id, trip_id) on delete cascade
);
create table public.itinerary_items (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null,
  day_id uuid not null,
  activity_id uuid,
  slot text not null check (slot in ('matin', 'midi', 'apres_midi', 'soir')),
  position int not null,
  title text not null,
  duration_min int check (duration_min > 0),
  duration_source text not null check (duration_source in ('user', 'estimated')),
  budget_eur numeric(8,2),
  notes text,
  foreign key (day_id, trip_id) references public.itinerary_days (id, trip_id) on delete cascade,
  foreign key (activity_id, trip_id) references public.activities (id, trip_id) on delete set null (activity_id)
);
create table public.ai_history (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null,
  participant_id uuid not null,
  kind text not null check (kind in ('import', 'generate', 'assistant')),
  input_hash text,
  request jsonb,
  response jsonb,
  created_at timestamptz not null default now(),
  foreign key (participant_id, trip_id) references public.participants (id, trip_id) on delete cascade
);
create index on public.ai_history (trip_id, kind, created_at desc);

alter table public.itinerary_versions enable row level security;
alter table public.itinerary_days enable row level security;
alter table public.itinerary_items enable row level security;
alter table public.ai_history enable row level security;
create policy versions_select on public.itinerary_versions for select to authenticated using (is_member(trip_id));
create policy days_select on public.itinerary_days for select to authenticated using (is_member(trip_id));
create policy items_select on public.itinerary_items for select to authenticated using (is_member(trip_id));
create policy ai_history_select on public.ai_history for select to authenticated using (is_member(trip_id));
create policy ai_history_insert on public.ai_history for insert to authenticated
  with check (participant_id = my_participant(trip_id));
-- Versions, jours et éléments : écriture uniquement via save_itinerary() (historique immuable).

create function public.save_itinerary(p_trip_id uuid, p_label text, p_source text, p_summary jsonb, p_days jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_me uuid := my_participant(p_trip_id); v_ver uuid; v_day uuid; d jsonb; i jsonb; n int;
begin
  if v_me is null then raise exception 'non_membre'; end if;
  perform 1 from trips where id = p_trip_id for update;
  insert into itinerary_versions (trip_id, version_no, label, source, summary, created_by)
  values (p_trip_id, coalesce((select max(version_no) from itinerary_versions where trip_id = p_trip_id), 0) + 1,
          p_label, p_source, coalesce(p_summary, '{}'), v_me)
  returning id into v_ver;
  for d in select jsonb_array_elements(p_days) loop
    insert into itinerary_days (trip_id, version_id, day_date, city, notes)
    values (p_trip_id, v_ver, (d->>'date')::date, d->>'city', d->>'notes') returning id into v_day;
    n := 0;
    for i in select jsonb_array_elements(coalesce(d->'items', '[]'::jsonb)) loop
      n := n + 1;
      insert into itinerary_items (trip_id, day_id, activity_id, slot, position, title, duration_min, duration_source, budget_eur, notes)
      values (p_trip_id, v_day, nullif(i->>'activity_id', '')::uuid, i->>'slot', n, i->>'title',
              (i->>'duration_min')::int, i->>'duration_source', (i->>'budget_eur')::numeric, i->>'notes');
    end loop;
  end loop;
  return v_ver;
end $$;

revoke execute on function public.save_itinerary(uuid, text, text, jsonb, jsonb) from public, anon;
grant execute on function public.save_itinerary(uuid, text, text, jsonb, jsonb) to authenticated;
alter publication supabase_realtime add table public.itinerary_versions;
