import type { SupabaseClient } from "@supabase/supabase-js";

// Jours et créneaux d'un programme en UNE requête (relations PostgREST) au lieu de trois à la suite. Si la base refuse
// l'imbrication (erreur PGRST…), on revient aux requêtes successives d'avant et on ne réessaie plus pendant la session.
let nestedWorks = true;

type Nested<D, I> = D & { position?: number; itinerary_items?: (I & { position?: number })[] };

const byPosition = (a: { position?: number }, b: { position?: number }) => (a.position ?? 0) - (b.position ?? 0);
const byDate = (a: { day_date?: string }, b: { day_date?: string }) => String(a.day_date ?? "").localeCompare(String(b.day_date ?? ""));

function flatten<D extends { id: string; day_date?: string }, I>(rows: Nested<D, I>[]) {
  const days = [...rows].sort(byDate);
  const items = days.flatMap((d) => [...(d.itinerary_items ?? [])].sort(byPosition));
  const bare = days.map((x) => {
    const d: Record<string, unknown> = { ...x };
    delete d.itinerary_items;
    return d as unknown as D;
  });
  return { days: bare, items: items as unknown as I[] };
}

const refused = (error: { code?: string } | null) => Boolean(error?.code?.startsWith("PGRST"));

// Contenu d'une version dont on connaît l'identifiant (comparaison, changement de version).
export async function fetchVersionContent<D extends { id: string; day_date?: string }, I>(
  sb: SupabaseClient, versionId: string, dayCols: string, itemCols: string,
) {
  if (nestedWorks) {
    const r = await sb.from("itinerary_days").select(`${dayCols},itinerary_items(${itemCols},position)`).eq("version_id", versionId).order("day_date");
    if (!r.error) return { ...flatten<D, I>((r.data ?? []) as unknown as Nested<D, I>[]), error: null };
    if (!refused(r.error)) return { days: [] as D[], items: [] as I[], error: r.error };
    nestedWorks = false;
  }
  const d = await sb.from("itinerary_days").select(dayCols).eq("version_id", versionId).order("day_date");
  const ids = ((d.data ?? []) as unknown as { id: string }[]).map((x) => x.id);
  const it = ids.length ? await sb.from("itinerary_items").select(itemCols).in("day_id", ids).order("position") : { data: [], error: null };
  return { days: (d.data ?? []) as unknown as D[], items: (it.data ?? []) as unknown as I[], error: d.error ?? it.error };
}

// Dernière version du voyage avec ses jours et créneaux, en une seule requête (carte).
export async function fetchLatestVersionContent<D extends { id: string; day_date?: string }, I>(
  sb: SupabaseClient, tripId: string, dayCols: string, itemCols: string,
) {
  if (nestedWorks) {
    const r = await sb.from("itinerary_versions").select(`id,itinerary_days(${dayCols},itinerary_items(${itemCols},position))`)
      .eq("trip_id", tripId).order("version_no", { ascending: false }).limit(1).maybeSingle();
    if (!r.error) {
      const days = ((r.data as unknown as { itinerary_days?: Nested<D, I>[] } | null)?.itinerary_days ?? []);
      return { ...flatten<D, I>(days), error: null };
    }
    if (!refused(r.error)) return { days: [] as D[], items: [] as I[], error: r.error };
    nestedWorks = false;
  }
  const v = await sb.from("itinerary_versions").select("id").eq("trip_id", tripId).order("version_no", { ascending: false }).limit(1).maybeSingle();
  if (v.error || !v.data) return { days: [] as D[], items: [] as I[], error: v.error };
  return fetchVersionContent<D, I>(sb, v.data.id, dayCols, itemCols);
}
