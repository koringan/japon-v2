-- Suppression définitive d'une version du programme, réservée au créateur du voyage.
create or replace function public.delete_itinerary_version(p_trip_id uuid, p_version_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not public.is_owner(p_trip_id) then
    raise exception 'reserve_au_createur';
  end if;
  delete from public.itinerary_versions
  where id = p_version_id and trip_id = p_trip_id;
  if not found then raise exception 'version_introuvable'; end if;
end;
$$;

revoke all on function public.delete_itinerary_version(uuid, uuid) from public, anon;
grant execute on function public.delete_itinerary_version(uuid, uuid) to authenticated;
