-- Migration 0012 : create_trip enregistre aussi l'arrivée et le départ, en un seul appel.
-- Avant, l'application créait le voyage puis faisait un second UPDATE dont l'erreur était ignorée.
-- L'ancienne signature (5 paramètres) est supprimée : deux surcharges rendraient l'appel ambigu.
drop function if exists public.create_trip(text, text, date, date, text);

create function public.create_trip(
  p_name text, p_destination text, p_start date, p_end date, p_display_name text,
  p_arrival text default null, p_departure text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if auth.uid() is null then raise exception 'non_authentifie'; end if;
  if (select count(*) from trips where created_by = auth.uid()) >= 5 then raise exception 'trop_de_voyages'; end if;
  insert into trips (name, destination, start_date, end_date, arrival_place, departure_place)
  values (trim(p_name), coalesce(nullif(trim(p_destination), ''), 'Japon'), p_start, p_end,
          nullif(left(trim(coalesce(p_arrival, '')), 120), ''), nullif(left(trim(coalesce(p_departure, '')), 120), ''))
  returning id into v_id;
  insert into participants (trip_id, user_id, display_name, color, role)
  values (v_id, auth.uid(), trim(p_display_name), '#B91C1C', 'owner');
  return v_id;
end $$;
revoke execute on function public.create_trip(text, text, date, date, text, text, text) from public, anon;
grant execute on function public.create_trip(text, text, date, date, text, text, text) to authenticated;
