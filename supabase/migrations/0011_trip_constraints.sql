-- Migration 0011 : les contraintes saisies pour l'IA (« Tokyo du 3 au 7, rythme tranquille… ») sont
-- enregistrées avec le voyage : elles survivent au rechargement et sont visibles de tous les membres.
-- trips n'est modifiable que par le propriétaire (RLS) : une fonction dédiée laisse tout membre
-- éditer ce seul champ, comme n'importe quel membre peut déjà lancer la génération.
alter table public.trips
  add column if not exists constraints text check (char_length(constraints) <= 1500);

create or replace function public.set_trip_constraints(p_trip_id uuid, p_constraints text)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'non_authentifie'; end if;
  if public.my_participant(p_trip_id) is null then raise exception 'non_membre'; end if;
  update public.trips
     set constraints = nullif(left(trim(coalesce(p_constraints, '')), 1500), '')
   where id = p_trip_id;
end;
$$;
revoke all on function public.set_trip_constraints(uuid, text) from public, anon;
grant execute on function public.set_trip_constraints(uuid, text) to authenticated;
