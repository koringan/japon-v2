import { supabase } from "@/lib/supabase";

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
let countries: Map<string, string> | null = null;
// Codes que Intl sait nommer mais qui ne sont pas des pays pour Nominatim (« FX » s'appelle aussi « France », « UK » n'est pas « GB »…).
const NOT_COUNTRIES = new Set(["FX", "UK", "AC", "CP", "DG", "EA", "EU", "EZ", "IC", "TA", "UN", "ZZ", "QO"]);

// Code pays ISO (« jp ») à partir du nom de destination (« Japon », « Japan »…), pour restreindre la recherche Nominatim.
// Les noms viennent d'Intl.DisplayNames (français et anglais) : pas de liste à maintenir. Destination qui n'est pas un
// pays (ville, région, « Europe ») : pas de restriction, la recherche reste mondiale.
export function countryCodeFor(destination?: string | null) {
  if (!destination) return undefined;
  if (!countries) {
    countries = new Map([["angleterre", "gb"], ["ecosse", "gb"], ["usa", "us"], ["uk", "gb"]]);
    for (const lang of ["fr", "en"]) {
      const names = new Intl.DisplayNames([lang], { type: "region" });
      for (let a = 65; a <= 90; a++) for (let b = 65; b <= 90; b++) {
        const code = String.fromCharCode(a, b);
        if (NOT_COUNTRIES.has(code) || code.startsWith("X")) continue;
        const name = names.of(code);
        if (name && name !== code) countries.set(fold(name), code.toLowerCase());
      }
    }
  }
  return countries.get(fold(destination));
}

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
