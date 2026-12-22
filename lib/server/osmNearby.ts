// « À proximité » gratuit : lieux d'OpenStreetMap interrogés avec l'API Overpass (aucune clé, aucun compte).
// Les serveurs publics sont réservés à un usage léger et communautaire
// (https://wiki.openstreetmap.org/wiki/Overpass_API) : une requête par clic, jamais en tâche de fond, avec un User-Agent
// identifiable, et un second serveur en secours. OpenStreetMap n'a ni notes ni avis : on trie par distance, et par
// notoriété (Wikipedia/Wikidata) pour les lieux à voir.
import type { NearbyKind, NearbyPlace } from "@/lib/nearby";
import { haversine } from "@/lib/server/places";

// Instances mondiales listées sur https://wiki.openstreetmap.org/wiki/Overpass_API. L'instance principale est réservée à un
// usage communautaire et réputée instable (504 fréquents, fil du forum OSM de janvier à mars 2026) : les autres prennent le relais.
const ENDPOINTS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.private.coffee/api/interpreter",
  "https://maps.vk.com/osm/tools/overpass/api/interpreter",
];
const UA = "JapanTripPlanner/1.0 (private trip planner)";
const ENDPOINT_TIMEOUT_MS = 9_000;
// Requêtes « couvertes » : le 2e serveur est sollicité si le 1er n'a pas répondu après ce délai, le 3e après le double. La 1re
// réponse valable l'emporte et annule les autres : en temps normal, une seule requête part.
const HEDGE_MS = 2_500;
// Les données OpenStreetMap bougent peu : on garde chaque réponse 6 h (par instance du serveur, au mieux) pour ménager les serveurs publics.
const CACHE_TTL_MS = 6 * 3600_000;
const CACHE_MAX = 300;
const FETCH_LIMIT = 400;
export const RESULT_LIMIT = 15;

// Filtres Overpass par type. Les lieux sans nom sont écartés : inutilisables dans une liste.
export const FILTERS: Record<NearbyKind, string[]> = {
  restaurant: [`["amenity"="restaurant"]`],
  cafe: [`["amenity"~"^(cafe|ice_cream)$"]`, `["shop"~"^(bakery|pastry|confectionery)$"]`],
  sight: [
    `["tourism"~"^(attraction|museum|gallery|viewpoint|zoo|aquarium|theme_park)$"]`,
    `["historic"~"^(castle|monument|ruins|archaeological_site)$"]`,
    `["amenity"="place_of_worship"]["religion"~"^(shinto|buddhist)$"]`,
    `["leisure"~"^(park|garden)$"]`,
  ],
  bar: [`["amenity"~"^(bar|pub)$"]`, `["amenity"="restaurant"]["cuisine"~"izakaya"]`],
};

export function overpassQuery(kind: NearbyKind, lat: number, lon: number, radius: number) {
  const around = `(around:${Math.round(radius)},${lat.toFixed(6)},${lon.toFixed(6)})`;
  const body = FILTERS[kind].map((f) => `  nwr${f}["name"]${around};`).join("\n");
  // maxsize bas : conseillé sur le forum OSM (2026) pour éviter les 504 quand les serveurs sont chargés ; amplement suffisant pour 400 résultats.
  return `[out:json][timeout:15][maxsize:33554432];\n(\n${body}\n);\nout center ${FETCH_LIMIT};`;
}

type Element = { type?: string; id?: number; lat?: number; lon?: number; center?: { lat?: number; lon?: number }; tags?: Record<string, string> };

const CUISINE: Record<string, string> = {
  ramen: "Ramen", sushi: "Sushi", udon: "Udon", soba: "Soba", tempura: "Tempura", yakitori: "Yakitori", izakaya: "Izakaya",
  tonkatsu: "Tonkatsu", okonomiyaki: "Okonomiyaki", kaiseki: "Kaiseki", curry: "Curry", japanese: "Cuisine japonaise", italian: "Italien",
  french: "Français", chinese: "Chinois", korean: "Coréen", burger: "Burgers", pizza: "Pizzas", seafood: "Fruits de mer", noodle: "Nouilles",
  yakiniku: "Yakiniku", unagi: "Anguille", sandwich: "Sandwichs", vegetarian: "Végétarien", vegan: "Végan", coffee_shop: "Café",
};
const TOURISM: Record<string, string> = {
  attraction: "Attraction", museum: "Musée", gallery: "Galerie", viewpoint: "Point de vue", zoo: "Zoo", aquarium: "Aquarium", theme_park: "Parc d'attractions",
};
const HISTORIC: Record<string, string> = { castle: "Château", monument: "Monument", ruins: "Ruines", archaeological_site: "Site archéologique" };

function typeLabel(t: Record<string, string>): string | null {
  const first = (t.cuisine ?? "").split(";")[0].trim().toLowerCase();
  const cuisine = first ? CUISINE[first] ?? first.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase()) : null;
  switch (t.amenity) {
    case "restaurant": return cuisine ? (t.cuisine?.toLowerCase().includes("izakaya") ? "Izakaya" : `Restaurant · ${cuisine}`) : "Restaurant";
    case "cafe": return "Café";
    case "ice_cream": return "Glacier";
    case "bar": return "Bar";
    case "pub": return "Pub";
    case "place_of_worship": return t.religion === "shinto" ? "Sanctuaire shinto" : t.religion === "buddhist" ? "Temple bouddhiste" : "Lieu de culte";
  }
  if (t.shop === "bakery") return "Boulangerie";
  if (t.shop === "pastry" || t.shop === "confectionery") return "Pâtisserie";
  if (t.tourism && TOURISM[t.tourism]) return TOURISM[t.tourism];
  if (t.historic && HISTORIC[t.historic]) return HISTORIC[t.historic];
  if (t.leisure === "park") return "Parc";
  if (t.leisure === "garden") return "Jardin";
  return null;
}

// Lieux bien documentés dans OpenStreetMap : Wikipedia ou Wikidata, patrimoine classé, attraction ou musée. Aucun lien avec la qualité d'un restaurant.
const notability = (t: Record<string, string>) =>
  (t.wikidata || t.wikipedia ? 2 : 0) + (t.heritage ? 1 : 0) + (t.tourism === "attraction" || t.tourism === "museum" ? 1 : 0);

const safeUrl = (u?: string) => (u && /^https?:\/\/\S+$/i.test(u) && u.length <= 300 ? u : null);

export function parseOverpass(elements: Element[], kind: NearbyKind, here: { lat: number; lon: number }): NearbyPlace[] {
  const seen = new Set<string>();
  const rows: (NearbyPlace & { score: number })[] = [];
  for (const el of elements) {
    const t = el.tags ?? {};
    const lat = el.lat ?? el.center?.lat, lon = el.lon ?? el.center?.lon;
    const local = t.name?.trim();
    if (!local || typeof lat !== "number" || typeof lon !== "number" || !el.type || typeof el.id !== "number") continue;
    const name = (t["name:fr"] || t["name:en"] || local).trim();
    // Un même lieu est souvent décrit deux fois (bâtiment et point) : on garde un exemplaire par nom et par carré d'environ 100 m.
    const key = `${name.toLowerCase()}|${lat.toFixed(3)}|${lon.toFixed(3)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    rows.push({
      id: `osm:${el.type}/${el.id}`, name, altName: local !== name ? local : null, type: typeLabel(t),
      rating: null, reviews: null, price: null, distance_m: Math.round(haversine(here, { lat, lon })), mapsUri: null,
      website: safeUrl(t.website ?? t["contact:website"]), score: kind === "sight" ? notability(t) : 0, lat, lon,
    });
  }
  rows.sort((a, b) => b.score - a.score || a.distance_m - b.distance_m);
  return rows.slice(0, RESULT_LIMIT).map((r) => ({
    id: r.id, name: r.name, altName: r.altName, type: r.type, rating: r.rating, reviews: r.reviews, price: r.price,
    distance_m: r.distance_m, lat: r.lat, lon: r.lon, mapsUri: r.mapsUri, website: r.website,
  }));
}

export class OsmError extends Error {}

const cache = new Map<string, { at: number; places: NearbyPlace[] }>();

const pause = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    signal.addEventListener("abort", () => { clearTimeout(t); reject(new OsmError("annulé")); }, { once: true });
  });

async function fetchEndpoint(url: string, query: string, cancel: AbortSignal): Promise<Element[]> {
  const host = new URL(url).host;
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "User-Agent": UA, "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
      body: new URLSearchParams({ data: query }).toString(),
      signal: AbortSignal.any([cancel, AbortSignal.timeout(ENDPOINT_TIMEOUT_MS)]),
    });
    if (!res.ok) throw new OsmError(`${host} : HTTP ${res.status}`);
    const data = (await res.json().catch(() => null)) as { elements?: Element[]; remark?: string } | null;
    // Overpass répond parfois 200 avec une « remark » (délai dépassé, mémoire) et une liste vide ou partielle.
    if (!data || !Array.isArray(data.elements) || (data.remark && data.elements.length === 0)) {
      throw new OsmError(`${host} : ${data?.remark ?? "réponse illisible"}`);
    }
    return data.elements;
  } catch (e) {
    throw e instanceof OsmError ? e : new OsmError(`${host} : ${e instanceof Error ? e.message : String(e)}`);
  }
}

export async function osmNearby(q: { lat: number; lon: number; radius: number; kind: NearbyKind }): Promise<NearbyPlace[]> {
  const key = `${q.kind}|${q.lat.toFixed(4)}|${q.lon.toFixed(4)}|${Math.round(q.radius)}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.places;

  const query = overpassQuery(q.kind, q.lat, q.lon, q.radius);
  const stop = new AbortController();
  const errors: string[] = [];
  // Le serveur n°i démarre après i × HEDGE_MS, ou tout de suite si le précédent vient d'échouer.
  const failed = ENDPOINTS.map(() => { let fn!: () => void; const done = new Promise<void>((r) => { fn = r; }); return { done, fn }; });
  const attempts = ENDPOINTS.map(async (url, i) => {
    if (i > 0) await Promise.race([pause(i * HEDGE_MS, stop.signal), failed[i - 1].done]);
    try {
      return await fetchEndpoint(url, query, stop.signal);
    } catch (e) {
      if (!stop.signal.aborted) errors.push(e instanceof Error ? e.message : String(e));
      failed[i].fn();
      throw e;
    }
  });
  let elements: Element[];
  try {
    elements = await Promise.any(attempts);
  } catch {
    // Toutes les erreurs, pas seulement la dernière : c'est ce qui permet de savoir quel serveur répond quoi dans les journaux Vercel.
    throw new OsmError(errors.join(" | ") || "aucun serveur");
  } finally {
    stop.abort();
  }
  const places = parseOverpass(elements, q.kind, { lat: q.lat, lon: q.lon });
  if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value as string);
  cache.set(key, { at: Date.now(), places });
  return places;
}
