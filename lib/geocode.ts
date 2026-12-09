import { supabase } from "@/lib/supabase";

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Nominatim (OpenStreetMap) : 1 requête par seconde au maximum, appelée depuis le navigateur ; résultat conservé en base.
export async function geocodeActivity(tripId: string, activityId: string, query: string) {
  const res = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=jp&extratags=1&accept-language=fr&q=${encodeURIComponent(query)}`);
  const r = res.ok ? (await res.json())[0] : null;
  if (!r) return false;
  const { error } = await supabase().from("locations").upsert({
    activity_id: activityId, trip_id: tripId, lat: Number(r.lat), lon: Number(r.lon), label: String(r.display_name).slice(0, 300),
    opening_hours: r.extratags?.opening_hours ? String(r.extratags.opening_hours).slice(0, 300) : null,
    source: "nominatim", status: "estimated",
  }, { onConflict: "activity_id" });
  return !error;
}
