-- Migration 0013 : quitter un voyage (membre) et supprimer un voyage (créateur).
-- Avant, rien ne permettait ni de partir, ni de supprimer un voyage créé par erreur (la limite de 5 voyages
-- par identité restait atteinte).

-- Un membre quitte le voyage. Le créateur ne peut pas partir : il supprime le voyage.
-- Ses envies restent au groupe (rattachées au créateur : elles portent des votes et peuvent être au programme) ;
-- ses votes, commentaires et son historique IA partent avec lui (ON DELETE CASCADE).
create or replace function public.leave_trip(p_trip_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_me uuid := public.my_participant(p_trip_id); v_owner uuid;
begin
  if auth.uid() is null then raise exception 'non_authentifie'; end if;
  if v_me is null then raise exception 'non_membre'; end if;
  select id into v_owner from public.participants where trip_id = p_trip_id and role = 'owner' limit 1;
  if v_me = v_owner then raise exception 'proprietaire_ne_peut_pas_quitter'; end if;
  update public.activities set author_id = v_owner where trip_id = p_trip_id and author_id = v_me;
  update public.itinerary_versions set created_by = null where trip_id = p_trip_id and created_by = v_me;
  delete from public.participants where id = v_me;
end;
$$;

-- Suppression définitive du voyage et de tout ce qui s'y rattache (cascade), réservée au créateur.
create or replace function public.delete_trip(p_trip_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not public.is_owner(p_trip_id) then raise exception 'reserve_au_createur'; end if;
  delete from public.trips where id = p_trip_id;
end;
$$;

revoke all on function public.leave_trip(uuid), public.delete_trip(uuid) from public, anon;
grant execute on function public.leave_trip(uuid), public.delete_trip(uuid) to authenticated;
