import type { SupabaseClient } from "@supabase/supabase-js";
import { respond, tripContext, HttpError, sha } from "@/lib/server/context";
import { countryCodeFor } from "@/lib/country";
import {
  GoogleError, dailyUnits, findPlaceId, firstPhoto, nearby, photoUri, placeUrl, placesEnabled,
  type Author,
} from "@/lib/server/places";
import { OsmError, osmNearby } from "@/lib/server/osmNearby";
import { isNearbyKind, type NearbyReply } from "@/lib/nearby";

export const maxDuration = 30;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_IDS = 10;
const PHOTO_WIDTH = 480;
const NEARBY_UNITS = 5; // Nearby Search (Enterprise) coûte environ 5 fois une photo
const RETRY_NOT_FOUND_MS = 7 * 24 * 3600 * 1000;

type Photo = { uri: string; authors: Author[]; mapsUri: string } | null;
type Row = { id: string; name: string; place: string | null; city: string | null };

async function pool<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]);
    }
  }));
  return out;
}

// Quota « places » : renvoie le nombre d'unités accordées. Si la migration 0014 n'est pas appliquée, on refuse plutôt que de
// laisser des appels payants sans plafond.
async function reserve(sb: SupabaseClient, tripId: string, units: number): Promise<number | "migration"> {
  const { data, error } = await sb.rpc("reserve_places_units", { p_trip_id: tripId, p_units: units, p_max: dailyUnits() });
  if (error) {
    if (error.code === "PGRST202" || /reserve_places_units/.test(error.message)) return "migration";
    console.error("reserve_places_units:", error.message);
    throw new HttpError(503, "Impossible de vérifier le budget Google. Réessaie dans un instant.");
  }
  return typeof data === "number" ? data : 0;
}

const failure = (e: unknown) => {
  if (e instanceof GoogleError) {
    console.error(`google places (${e.kind}):`, e.message);
    return { enabled: true, reason: e.kind, message: e.kind === "config" ? "La clé Google est refusée : vérifie qu'elle est valide, que « Places API (New) » est activée et que la facturation est configurée." : "Google ne répond pas pour l'instant." };
  }
  throw e;
};

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return respond(async () => {
    const { sb } = await tripContext(req, id);
    const body = await req.json().catch(() => ({}));
    // « À proximité » marche sans clé Google (OpenStreetMap) ; les photos Google, non.
    if (body.action === "nearby") return await nearbyPlaces(sb, id, body);
    if (body.action !== "photos") throw new HttpError(400, "Action inconnue.");
    if (!placesEnabled()) return { enabled: false };
    const { data: trip } = await sb.from("trips").select("destination").eq("id", id).maybeSingle();
    try {
      return await photos(sb, id, body.ids, trip?.destination ?? null, countryCodeFor(trip?.destination));
    } catch (e) {
      return failure(e);
    }
  });
}

async function photos(sb: SupabaseClient, tripId: string, rawIds: unknown, destination: string | null, region?: string) {
  const ids = [...new Set(Array.isArray(rawIds) ? rawIds.filter((v): v is string => typeof v === "string" && UUID.test(v)) : [])].slice(0, MAX_IDS);
  if (ids.length === 0) throw new HttpError(400, "Aucune envie demandée.");
  const [acts, locs, refs] = await Promise.all([
    sb.from("activities").select("id,name,place,city").eq("trip_id", tripId).in("id", ids),
    sb.from("locations").select("activity_id,lat,lon").eq("trip_id", tripId).in("activity_id", ids),
    sb.from("place_refs").select("activity_id,query_key,google_place_id,resolved_at").eq("trip_id", tripId).in("activity_id", ids),
  ]);
  if (acts.error) throw new HttpError(503, "Lecture des envies impossible.");
  // Si la table place_refs n'existe pas encore (migration 0014 non appliquée), on cherche à chaque fois : gratuit, mais plus lent.
  if (refs.error) console.warn("place_refs:", refs.error.message);
  const at = new Map((locs.data ?? []).map((l) => [l.activity_id as string, { lat: l.lat as number, lon: l.lon as number }]));
  const known = new Map((refs.data ?? []).map((r) => [r.activity_id as string, r]));
  const result: Record<string, Photo> = Object.fromEntries(ids.map((i) => [i, null]));

  // 1) Identifiant Google de chaque envie (gratuit), puis référence de photo (gratuit).
  const found = await pool((acts.data ?? []) as Row[], 5, async (a) => {
    try {
      return await resolve(a);
    } catch (e) {
      // Un réglage de clé refusé concerne tout le lot ; une panne ponctuelle sur une envie ne doit pas priver les autres de photo.
      if (e instanceof GoogleError && e.kind === "config") throw e;
      console.warn("google lookup:", e instanceof Error ? e.message : e);
      return null;
    }
  });
  async function resolve(a: Row) {
    const key = sha([a.name, a.place ?? "", a.city ?? ""].join("|").toLowerCase()).slice(0, 16);
    const ref = known.get(a.id);
    let placeId: string | null;
    const fresh = ref && ref.query_key === key && (ref.google_place_id || Date.now() - new Date(ref.resolved_at as string).getTime() < RETRY_NOT_FOUND_MS);
    if (fresh) placeId = (ref!.google_place_id as string | null) ?? null;
    else {
      const near = at.get(a.id);
      const query = [a.name, a.place, a.city, near ? null : destination].filter(Boolean).join(", ");
      placeId = await findPlaceId({ query, near, region });
      const saved = await sb.from("place_refs").upsert({ activity_id: a.id, trip_id: tripId, query_key: key, google_place_id: placeId, resolved_at: new Date().toISOString() }, { onConflict: "activity_id" });
      if (saved.error) console.warn("place_refs upsert:", saved.error.message);
    }
    if (!placeId) return null;
    const photo = await firstPhoto(placeId);
    return photo ? { activity: a, placeId, photo } : null;
  }
  const withPhoto = found.filter((f): f is NonNullable<typeof f> => f !== null);

  // 2) Seul le téléchargement d'une photo est facturé : on réserve ces unités juste avant, et on s'arrête à ce que le budget accorde.
  let limited = false;
  if (withPhoto.length > 0) {
    const granted = await reserve(sb, tripId, withPhoto.length);
    if (granted === "migration") return { enabled: true, reason: "migration", message: "Applique la migration 0014 dans Supabase pour activer les photos Google.", photos: result };
    limited = granted < withPhoto.length;
    await pool(withPhoto.slice(0, granted), 5, async ({ activity, placeId, photo }) => {
      try {
        const uri = await photoUri(photo.name, PHOTO_WIDTH);
        if (uri) result[activity.id] = { uri, authors: photo.authors, mapsUri: placeUrl(placeId, activity.name) };
      } catch (e) {
        if (e instanceof GoogleError && e.kind === "config") throw e;
        console.warn("google photo:", e instanceof Error ? e.message : e);
      }
    });
    // Les photos non accordées restent absentes : le client garde la photo de repli.
    for (const f of withPhoto.slice(granted)) delete result[f.activity.id];
  }
  return { enabled: true, limited, photos: result };
}

async function nearbyPlaces(sb: SupabaseClient, tripId: string, body: { activityId?: unknown; radius?: unknown; kind?: unknown }): Promise<NearbyReply> {
  if (typeof body.activityId !== "string" || !UUID.test(body.activityId)) throw new HttpError(400, "Envie inconnue.");
  if (!isNearbyKind(body.kind)) throw new HttpError(400, "Type de lieu inconnu.");
  const kind = body.kind;
  const radius = typeof body.radius === "number" && Number.isFinite(body.radius) ? Math.min(5000, Math.max(200, Math.round(body.radius))) : 500;
  const [act, loc] = await Promise.all([
    sb.from("activities").select("id,name").eq("trip_id", tripId).eq("id", body.activityId).maybeSingle(),
    sb.from("locations").select("lat,lon").eq("trip_id", tripId).eq("activity_id", body.activityId).maybeSingle(),
  ]);
  if (!act.data) throw new HttpError(404, "Envie introuvable.");
  if (!loc.data) throw new HttpError(409, "Cette envie n'a pas encore de position : géolocalise-la depuis la carte.");
  const at = { lat: loc.data.lat as number, lon: loc.data.lon as number };

  // Avec une clé Google (payante) : notes et avis. Si Google ne peut pas répondre (budget du jour, clé refusée, panne),
  // la liste vient d'OpenStreetMap plutôt que d'une erreur.
  let note: string | undefined;
  if (placesEnabled()) {
    try {
      const granted = await reserve(sb, tripId, NEARBY_UNITS);
      if (granted === "migration") note = "Migration 0014 non appliquée : liste OpenStreetMap à la place.";
      else if (granted < NEARBY_UNITS) note = "Budget Google du jour atteint : liste OpenStreetMap à la place.";
      else {
        const { data: trip } = await sb.from("trips").select("destination").eq("id", tripId).maybeSingle();
        const places = await nearby({ ...at, radius, kind, region: countryCodeFor(trip?.destination) });
        return { source: "google", places, radius };
      }
    } catch (e) {
      if (!(e instanceof GoogleError || e instanceof HttpError)) throw e;
      console.error("google places (nearby):", e.message);
      note = "Google ne répond pas : liste OpenStreetMap à la place.";
    }
  }
  try {
    return { source: "osm", places: await osmNearby({ ...at, radius, kind }), radius, ...(note ? { note } : {}) };
  } catch (e) {
    if (!(e instanceof OsmError)) throw e;
    console.error("overpass:", e.message);
    throw new HttpError(503, "OpenStreetMap ne répond pas pour l'instant. Réessaie dans un moment.");
  }
}
