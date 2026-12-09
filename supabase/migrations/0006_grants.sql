-- Migration 0006 : droits d'accès explicites.
-- Depuis le 30 octobre 2026, Supabase n'accorde plus automatiquement l'accès des nouvelles tables
-- au Data API : sans ces GRANT, toute requête renvoie « permission denied for table » (42501).
-- Droits minimaux : la sécurité fine reste assurée par les policies RLS et les colonnes autorisées.
grant usage on schema public to anon, authenticated;

grant select on public.trips to authenticated;
grant update (name, destination, start_date, end_date, budget_note, notes) on public.trips to authenticated;
grant select on public.participants to authenticated;
grant select on public.invitations to authenticated;
grant select, delete on public.activities to authenticated;
grant select, insert, update, delete on public.votes to authenticated;
grant select, insert, delete on public.comments to authenticated;
grant select on public.itinerary_versions, public.itinerary_days, public.itinerary_items to authenticated;
grant select, insert on public.ai_history to authenticated;
grant select, insert, update, delete on public.locations to authenticated;
grant select, insert, update, delete on public.travel_legs to authenticated;

-- Fonctions appelées par les policies RLS et par l'application (les RPC ont déjà leur GRANT dans 0001 à 0005).
grant execute on function public.is_member(uuid), public.is_owner(uuid), public.my_participant(uuid) to authenticated;
grant execute on function public.ping() to anon, authenticated;
