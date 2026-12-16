-- Migration 0010 : rembourser un appel IA qui a échoué avant d'avoir produit un résultat.
-- Avant, le quota était réservé puis jamais rendu : un 503 ou un timeout Gemini consommait une des
-- générations de 24 h de tout le groupe.
-- La fonction est appelable par tout membre (les routes agissent avec le jeton de l'utilisateur) : pour
-- qu'elle ne serve pas à contourner le quota, les remboursements sont plafonnés à 5 par fenêtre de 24 h
-- et par fonctionnalité. Un appel qui échoue vraiment est rare ; 5 suffisent largement.
alter table public.ai_quota_usage
  add column if not exists refund_count integer not null default 0 check (refund_count >= 0);

-- La fenêtre se réinitialise dans reserve_ai_quota : on remet aussi le compteur de remboursements à zéro.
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
  insert into public.ai_quota_usage (trip_id, kind, window_started_at, request_count, refund_count)
  values (p_trip_id, p_kind, now(), 1, 0)
  on conflict (trip_id, kind) do update
    set window_started_at = case
          when ai_quota_usage.window_started_at <= now() - interval '24 hours' then now()
          else ai_quota_usage.window_started_at end,
        request_count = case
          when ai_quota_usage.window_started_at <= now() - interval '24 hours' then 1
          else ai_quota_usage.request_count + 1 end,
        refund_count = case
          when ai_quota_usage.window_started_at <= now() - interval '24 hours' then 0
          else ai_quota_usage.refund_count end
  returning request_count into v_count;
  if v_count > p_max then raise exception 'quota_atteint'; end if;
  return v_count;
end;
$$;

create or replace function public.refund_ai_quota(p_trip_id uuid, p_kind text)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'non_authentifie'; end if;
  if public.my_participant(p_trip_id) is null then raise exception 'non_membre'; end if;
  update public.ai_quota_usage
     set request_count = request_count - 1, refund_count = refund_count + 1
   where trip_id = p_trip_id and kind = p_kind
     and window_started_at > now() - interval '24 hours'
     and request_count > 0 and refund_count < 5;
end;
$$;
revoke all on function public.refund_ai_quota(uuid, text) from public, anon;
grant execute on function public.refund_ai_quota(uuid, text) to authenticated;
