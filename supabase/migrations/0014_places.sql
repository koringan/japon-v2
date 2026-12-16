-- Migration 0014 : photos et « À proximité » via Google Places (fonctionnalité optionnelle).
-- Google autorise à conserver indéfiniment un identifiant de lieu (place ID) mais pas le reste de ses données
-- (photos, notes, coordonnées…) : on ne garde donc ici que cet identifiant, pour ne chercher chaque envie qu'une fois.
create table if not exists public.place_refs (
  activity_id uuid primary key,
  trip_id uuid not null,
  -- empreinte de « nom|lieu|ville » : si l'envie change, la route refait la recherche
  query_key text not null,
  -- null = recherche faite, aucun lieu trouvé (on ne réessaie qu'après quelques jours)
  google_place_id text,
  resolved_at timestamptz not null default now(),
  foreign key (activity_id, trip_id) references public.activities (id, trip_id) on delete cascade
);
alter table public.place_refs enable row level security;
drop policy if exists place_refs_select on public.place_refs;
drop policy if exists place_refs_write on public.place_refs;
create policy place_refs_select on public.place_refs for select to authenticated using (is_member(trip_id));
create policy place_refs_write on public.place_refs for all to authenticated
  using (is_member(trip_id)) with check (is_member(trip_id));
grant select, insert, update, delete on public.place_refs to authenticated;

-- Budget de requêtes Google par voyage et par fenêtre glissante de 24 h (une photo = 1 unité, une recherche « À proximité » = 5).
-- Contrairement à reserve_ai_quota, la fonction accorde « autant que possible » : demander 10 unités quand il en reste 4
-- renvoie 4, pour que les premières photos s'affichent au lieu de tout refuser. Elle réutilise la table ai_quota_usage (kind = 'places').
create or replace function public.reserve_places_units(p_trip_id uuid, p_units integer, p_max integer)
returns integer
language plpgsql security definer set search_path = public as $$
declare v_used integer; v_granted integer;
begin
  if auth.uid() is null then raise exception 'non_authentifie'; end if;
  if public.my_participant(p_trip_id) is null then raise exception 'non_membre'; end if;
  if p_units < 1 or p_units > 50 or p_max < 1 or p_max > 5000 then raise exception 'quota_parametres_invalides'; end if;
  insert into public.ai_quota_usage (trip_id, kind, window_started_at, request_count)
  values (p_trip_id, 'places', now(), 0)
  on conflict (trip_id, kind) do update
    set window_started_at = case
          when ai_quota_usage.window_started_at <= now() - interval '24 hours' then now()
          else ai_quota_usage.window_started_at end,
        request_count = case
          when ai_quota_usage.window_started_at <= now() - interval '24 hours' then 0
          else ai_quota_usage.request_count end
  returning request_count into v_used;
  v_granted := greatest(0, least(p_units, p_max - v_used));
  if v_granted > 0 then
    update public.ai_quota_usage set request_count = request_count + v_granted
     where trip_id = p_trip_id and kind = 'places';
  end if;
  return v_granted;
end;
$$;
revoke all on function public.reserve_places_units(uuid, integer, integer) from public, anon;
grant execute on function public.reserve_places_units(uuid, integer, integer) to authenticated;
