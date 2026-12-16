// Google Places API (New), appelée uniquement depuis le serveur : la clé n'est jamais envoyée au navigateur.
// Coûts (https://developers.google.com/maps/billing/pricing) :
//  - recherche de l'identifiant (Text Search, masque « places.id ») et lecture des références de photos (Place Details,
//    masque « photos ») : SKU « IDs Only », sans facturation ;
//  - téléchargement d'une photo (Place Photos) : facturé « Place Details Photos » ;
//  - « À proximité » (Nearby Search avec note et prix) : SKU Enterprise.
// Règles de conservation (https://developers.google.com/maps/documentation/places/web-service/policies) : seul le place ID
// peut être gardé ; les noms de photos expirent et ne sont jamais gardés.

const BASE = "https://places.googleapis.com/v1";

export const placesEnabled = () => Boolean(process.env.GOOGLE_MAPS_API_KEY);

// Budget par voyage et par 24 h, en unités (photo = 1, « À proximité » = 5). Réglable sans toucher au code.
export function dailyUnits() {
  const n = Number(process.env.GOOGLE_PLACES_DAILY_UNITS);
  return Number.isInteger(n) && n >= 1 && n <= 5000 ? n : 400;
}

export type GoogleErrorKind = "config" | "quota" | "upstream";
export class GoogleError extends Error {
  constructor(public kind: GoogleErrorKind, message: string, public status = 0) {
    super(message);
  }
}

async function call<T>(path: string, init: { method?: string; mask?: string; body?: unknown; query?: string }): Promise<T> {
  const key = process.env.GOOGLE_MAPS_API_KEY;
  if (!key) throw new GoogleError("config", "Clé Google absente.");
  const headers: Record<string, string> = { "X-Goog-Api-Key": key };
  if (init.mask) headers["X-Goog-FieldMask"] = init.mask;
  if (init.body !== undefined) headers["Content-Type"] = "application/json";
  const res = await fetch(`${BASE}${path}${init.query ? `?${init.query}` : ""}`, {
    method: init.method ?? "GET",
    headers,
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    signal: AbortSignal.timeout(10_000),
  }).catch((e: unknown) => {
    throw new GoogleError("upstream", `Google injoignable : ${e instanceof Error ? e.message : String(e)}`);
  });
  if (res.ok) return (await res.json()) as T;
  const detail = await res.json().catch(() => null) as { error?: { message?: string; status?: string } } | null;
  const message = `${res.status} ${detail?.error?.status ?? ""} ${detail?.error?.message ?? ""}`.trim();
  // 400 « API key not valid » et 403 (API non activée, clé restreinte, facturation absente) : réglage à corriger, pas panne passagère.
  if (res.status === 403 || res.status === 401 || (res.status === 400 && /api key|API_KEY/i.test(message))) throw new GoogleError("config", message, res.status);
  if (res.status === 429) throw new GoogleError("quota", message, res.status);
  throw new GoogleError("upstream", message, res.status);
}

export type Author = { name: string; uri: string | null };
export type PhotoRef = { name: string; authors: Author[] };

const toAuthors = (list: unknown): Author[] =>
  (Array.isArray(list) ? list : [])
    .map((a: { displayName?: unknown; uri?: unknown }) => ({ name: typeof a?.displayName === "string" ? a.displayName : "", uri: typeof a?.uri === "string" ? a.uri : null }))
    .filter((a) => a.name);

// Recherche l'identifiant Google d'un lieu. Masque « places.id » seul : SKU IDs Only.
export async function findPlaceId(q: { query: string; near?: { lat: number; lon: number }; region?: string }): Promise<string | null> {
  const body: Record<string, unknown> = { textQuery: q.query, pageSize: 1, languageCode: "fr" };
  if (q.region) body.regionCode = q.region.toUpperCase();
  if (q.near) body.locationBias = { circle: { center: { latitude: q.near.lat, longitude: q.near.lon }, radius: 5000 } };
  const data = await call<{ places?: { id?: string }[] }>("/places:searchText", { method: "POST", mask: "places.id", body });
  return data.places?.[0]?.id ?? null;
}

// Première photo d'un lieu (nom + auteurs). Masque « photos » : SKU IDs Only. Le nom expire : à ne jamais conserver.
export async function firstPhoto(placeId: string): Promise<PhotoRef | null> {
  const data = await call<{ photos?: { name?: string; authorAttributions?: unknown }[] }>(`/places/${encodeURIComponent(placeId)}`, { mask: "photos" });
  const p = data.photos?.find((x) => typeof x.name === "string");
  return p?.name ? { name: p.name, authors: toAuthors(p.authorAttributions) } : null;
}

// Adresse (googleusercontent) d'une photo de largeur donnée. Cette requête est la seule facturée du parcours photo.
export async function photoUri(photoName: string, maxWidthPx: number): Promise<string | null> {
  // photoName vient de Google (« places/ID/photos/REF ») : on vérifie sa forme avant de le replacer dans une URL.
  if (!/^places\/[\w-]+\/photos\/[\w-]+$/.test(photoName)) return null;
  const data = await call<{ photoUri?: string }>(`/${photoName}/media`, { query: `maxWidthPx=${Math.round(maxWidthPx)}&skipHttpRedirect=true` });
  return typeof data.photoUri === "string" && data.photoUri.startsWith("https://") ? data.photoUri : null;
}

export const NEARBY_KINDS = {
  restaurant: ["restaurant"],
  cafe: ["cafe", "coffee_shop", "bakery", "tea_house"],
  sight: ["tourist_attraction", "museum", "park", "garden", "historical_landmark", "buddhist_temple", "shinto_shrine", "castle", "art_gallery", "cultural_landmark", "aquarium", "zoo", "amusement_park"],
  bar: ["bar", "pub", "japanese_izakaya_restaurant"],
} as const;
export type NearbyKind = keyof typeof NEARBY_KINDS;
export const isNearbyKind = (k: unknown): k is NearbyKind => typeof k === "string" && Object.hasOwn(NEARBY_KINDS, k);

export type NearbyPlace = {
  id: string; name: string; type: string | null; rating: number; reviews: number; price: string | null; distance_m: number; mapsUri: string;
};

const PRICE: Record<string, string> = {
  PRICE_LEVEL_INEXPENSIVE: "¥", PRICE_LEVEL_MODERATE: "¥¥", PRICE_LEVEL_EXPENSIVE: "¥¥¥", PRICE_LEVEL_VERY_EXPENSIVE: "¥¥¥¥",
};

export function haversine(a: { lat: number; lon: number }, b: { lat: number; lon: number }) {
  const rad = (x: number) => (x * Math.PI) / 180;
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lon - a.lon) / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(h));
}

// « Maps URLs » : `query` est obligatoire, `query_place_id` désigne le lieu exact.
export const placeUrl = (placeId: string, name: string) =>
  `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(name)}&query_place_id=${encodeURIComponent(placeId)}`;

// Seuils : au Japon la note moyenne tourne autour de 3,5 ; 4,0 avec au moins 30 avis écarte les lieux sans recul.
export const MIN_RATING = 4;
export const MIN_REVIEWS = 30;

export async function nearby(q: { lat: number; lon: number; radius: number; kind: NearbyKind; region?: string }): Promise<NearbyPlace[]> {
  const body: Record<string, unknown> = {
    includedTypes: NEARBY_KINDS[q.kind], maxResultCount: 20, rankPreference: "POPULARITY", languageCode: "fr",
    locationRestriction: { circle: { center: { latitude: q.lat, longitude: q.lon }, radius: q.radius } },
  };
  if (q.region) body.regionCode = q.region.toUpperCase();
  const data = await call<{ places?: Array<{
    id?: string; displayName?: { text?: string }; location?: { latitude?: number; longitude?: number };
    rating?: number; userRatingCount?: number; priceLevel?: string; primaryTypeDisplayName?: { text?: string }; businessStatus?: string;
  }> }>("/places:searchNearby", {
    method: "POST", body,
    mask: "places.id,places.displayName,places.location,places.rating,places.userRatingCount,places.priceLevel,places.primaryTypeDisplayName,places.businessStatus",
  });
  const here = { lat: q.lat, lon: q.lon };
  const scored: (NearbyPlace & { score: number })[] = [];
  for (const p of data.places ?? []) {
    const lat = p.location?.latitude, lon = p.location?.longitude;
    if (!p.id || !p.displayName?.text || typeof lat !== "number" || typeof lon !== "number") continue;
    if (p.businessStatus && p.businessStatus !== "OPERATIONAL") continue;
    if (typeof p.rating !== "number" || typeof p.userRatingCount !== "number") continue;
    if (p.rating < MIN_RATING || p.userRatingCount < MIN_REVIEWS) continue;
    // Moyenne « bayésienne » : une note de 4,8 sur 31 avis ne passe pas devant 4,6 sur 2 000 avis.
    const score = (p.rating * p.userRatingCount + 3.8 * 50) / (p.userRatingCount + 50);
    scored.push({
      id: p.id, name: p.displayName.text, type: p.primaryTypeDisplayName?.text ?? null, rating: p.rating, reviews: p.userRatingCount,
      price: p.priceLevel ? PRICE[p.priceLevel] ?? null : null, distance_m: Math.round(haversine(here, { lat, lon })), mapsUri: placeUrl(p.id, p.displayName.text), score,
    });
  }
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, 12).map((p) => ({
    id: p.id, name: p.name, type: p.type, rating: p.rating, reviews: p.reviews, price: p.price, distance_m: p.distance_m, mapsUri: p.mapsUri,
  }));
}
