import { supabase } from "@/lib/supabase";

const DAY = 86_400_000;
const utc = (iso: string) => Date.parse(iso + "T00:00:00Z");

// Nombre de jours entre deux dates « AAAA-MM-JJ » (calcul en UTC : pas d'effet du changement d'heure).
export const daysBetween = (a: string, b: string) => Math.round((utc(b) - utc(a)) / DAY);

export function shiftIso(date: string, days: number) {
  return new Date(utc(date) + days * DAY).toISOString().slice(0, 10);
}

// Enregistre le dernier programme avec tous ses jours décalés, comme NOUVELLE version (l'ancienne reste restaurable).
// Renvoie l'identifiant de la version créée, ou null s'il n'y a pas encore de programme.
export async function shiftLatestItinerary(tripId: string, deltaDays: number): Promise<string | null> {
  const sb = supabase();
  const { data: ver, error: verError } = await sb.from("itinerary_versions").select("id,summary")
    .eq("trip_id", tripId).order("version_no", { ascending: false }).limit(1).maybeSingle();
  if (verError) throw verError;
  if (!ver) return null;
  const { data: days, error: daysError } = await sb.from("itinerary_days").select("id,day_date,city,notes").eq("version_id", ver.id).order("day_date");
  if (daysError) throw daysError;
  const ids = (days ?? []).map((d) => d.id);
  const { data: items, error: itemsError } = ids.length
    ? await sb.from("itinerary_items").select("day_id,slot,activity_id,title,duration_min,duration_source,budget_eur,notes").in("day_id", ids).order("position")
    : { data: [], error: null };
  if (itemsError) throw itemsError;
  const p_days = (days ?? []).map((d) => ({
    date: shiftIso(d.day_date, deltaDays), city: d.city, notes: d.notes,
    items: (items ?? []).filter((i) => i.day_id === d.id).map((i) => ({
      slot: i.slot, activity_id: i.activity_id, title: i.title, duration_min: i.duration_min,
      duration_source: i.duration_source, budget_eur: i.budget_eur, notes: i.notes,
    })),
  }));
  const { data: newId, error } = await sb.rpc("save_itinerary", {
    p_trip_id: tripId, p_label: "Dates décalées", p_source: "manual", p_summary: ver.summary ?? {}, p_days,
  });
  if (error) throw error;
  return newId as string;
}
