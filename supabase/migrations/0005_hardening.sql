-- Migration 0005 : limite de voyages, reconnexion d'identité, ping de maintien d'activité
create function public.ping() returns timestamptz language sql stable as $$ select now() $$;
grant execute on function public.ping() to anon, authenticated;

-- create_trip : même fonction qu'en 0001, avec une limite de 5 voyages par identité
create or replace function public.create_trip(p_name text, p_destination text, p_start date, p_end date, p_display_name text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if auth.uid() is null then raise exception 'non_authentifie'; end if;
  if (select count(*) from trips where created_by = auth.uid()) >= 5 then raise exception 'trop_de_voyages'; end if;
  insert into trips (name, destination, start_date, end_date)
  values (trim(p_name), coalesce(nullif(trim(p_destination), ''), 'Japon'), p_start, p_end)
  returning id into v_id;
  insert into participants (trip_id, user_id, display_name, color, role)
  values (v_id, auth.uid(), trim(p_display_name), '#B91C1C', 'owner');
  return v_id;
end $$;

-- Reconnexion : un lien à usage unique (24 h) transfère l'identité d'un participant vers un nouvel appareil.
-- Seul le hash du jeton est stocké ; aucune policy : accès par les fonctions uniquement.
create table public.participant_recovery (
  participant_id uuid primary key references public.participants on delete cascade,
  token_hash text not null,
  expires_at timestamptz not null
);
alter table public.participant_recovery enable row level security;

create function public.create_recovery_link(p_trip_id uuid) returns text
language plpgsql security definer set search_path = public as $$
declare v_me uuid := my_participant(p_trip_id); v_token text := encode(extensions.gen_random_bytes(24), 'hex');
begin
  if v_me is null then raise exception 'non_membre'; end if;
  insert into participant_recovery (participant_id, token_hash, expires_at)
  values (v_me, encode(extensions.digest(v_token, 'sha256'), 'hex'), now() + interval '24 hours')
  on conflict (participant_id) do update set token_hash = excluded.token_hash, expires_at = excluded.expires_at;
  return v_token;
end $$;

create function public.recover_participant(p_token text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_part participants;
begin
  if auth.uid() is null then raise exception 'non_authentifie'; end if;
  select p.* into v_part from participant_recovery r join participants p on p.id = r.participant_id
   where r.token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex') and r.expires_at > now()
   for update of p;
  if not found then raise exception 'recuperation_invalide'; end if;
  if exists (select 1 from participants where trip_id = v_part.trip_id and user_id = auth.uid() and id <> v_part.id) then
    raise exception 'deja_membre';
  end if;
  update participants set user_id = auth.uid() where id = v_part.id;
  delete from participant_recovery where participant_id = v_part.id;
  return v_part.trip_id;
end $$;

revoke execute on function public.create_recovery_link(uuid), public.recover_participant(text) from public, anon;
grant execute on function public.create_recovery_link(uuid), public.recover_participant(text) to authenticated;
