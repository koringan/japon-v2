-- Atomic rolling 24-hour AI quotas per trip and feature.
create table if not exists public.ai_quota_usage (
  trip_id uuid not null references public.trips(id) on delete cascade,
  kind text not null,
  window_started_at timestamptz not null default now(),
  request_count integer not null default 0 check (request_count >= 0),
  primary key (trip_id, kind)
);
alter table public.ai_quota_usage enable row level security;

create or replace function public.reserve_ai_quota(p_trip_id uuid, p_kind text, p_max integer)
returns integer
language plpgsql security definer set search_path = public as $$
declare v_count integer;
begin
  if auth.uid() is null then raise exception 'non_authentifie'; end if;
  if public.my_participant(p_trip_id) is null then raise exception 'non_membre'; end if;
  if p_kind not in ('assistant', 'generate', 'import') or p_max < 1 or p_max > 100 then
    raise exception 'quota_parametres_invalides';
  end if;
  insert into public.ai_quota_usage (trip_id, kind, window_started_at, request_count)
  values (p_trip_id, p_kind, now(), 1)
  on conflict (trip_id, kind) do update
    set window_started_at = case
          when ai_quota_usage.window_started_at <= now() - interval '24 hours' then now()
          else ai_quota_usage.window_started_at end,
        request_count = case
          when ai_quota_usage.window_started_at <= now() - interval '24 hours' then 1
          else ai_quota_usage.request_count + 1 end
  returning request_count into v_count;
  if v_count > p_max then raise exception 'quota_atteint'; end if;
  return v_count;
end;
$$;
revoke all on function public.reserve_ai_quota(uuid, text, integer) from public, anon;
grant execute on function public.reserve_ai_quota(uuid, text, integer) to authenticated;
