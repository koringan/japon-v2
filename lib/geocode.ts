import { supabase } from "@/lib/supabase";
import { countryCodeFor } from "@/lib/country";

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const countryByTrip = new Map<string, string | undefined>();
async function tripCountry(tripId: string) {
  if (countryByTrip.has(tripId)) return countryByTrip.get(tripId);
  const { data } = await supabase().from("trips").select("destination").eq("id", tripId).maybeSingle();
  const code = countryCodeFor(data?.destination);
  // On ne mémorise que si la lecture a abouti : un échec réseau ne doit pas figer « pas de pays ».
  if (data) countryByTrip.set(tripId, code);
  return code;
}

// Nominatim (OpenStreetMap) : 1 requête par seconde au maximum, appelée depuis le navigateur ; résultat conservé en base.
export async function geocodeActivity(tripId: string, activityId: string, query: string) {
  const country = await tripCountry(tripId);
  const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1${country ? `&countrycodes=${country}` : ""}&extratags=1&accept-language=fr&q=${encodeURIComponent(query)}`;
  const res = await fetch(url);
  const r = res.ok ? (await res.json())[0] : null;
  if (!r) return false;
  const { error } = await supabase().from("locations").upsert({
    activity_id: activityId, trip_id: tripId, lat: Number(r.lat), lon: Number(r.lon), label: String(r.display_name).slice(0, 300),
    opening_hours: r.extratags?.opening_hours ? String(r.extratags.opening_hours).slice(0, 300) : null,
    source: "nominatim", status: "estimated",
  }, { onConflict: "activity_id" });
  return !error;
}
