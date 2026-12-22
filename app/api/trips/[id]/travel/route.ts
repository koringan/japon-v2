import { respond, tripContext, HttpError } from "@/lib/server/context";

export const maxDuration = 60;

const UA = "JapanTripPlanner/1.0 (private trip planner)";
const MAX_FOOT_M = 3000;
const MAX_PAIRS = 200;
// Le serveur OSRM public est limité à ~1 requête par seconde : on arrête de calculer au bout de 40 s (maxDuration : 60 s)
// et on renvoie `remaining` ; le client rappelle pour la suite avec les paires encore sans résultat.
const BUDGET_MS = 40_000;
const CACHE_CHUNK = 40;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
type P = { lat: number; lon: number };
type Shape = [number, number][]; // [longitude, latitude]

// Forme des trajets, gardée par instance du serveur (la table travel_legs ne contient que distance et durée). Le navigateur
// en garde aussi une copie : le serveur public n'est sollicité qu'une fois par trajet et par appareil.
const shapes = new Map<string, Shape>();
const SHAPES_MAX = 500;

function haversine(a: P, b: P) {
  const rad = (x: number) => (x * Math.PI) / 180;
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lon - a.lon) / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(h));
}

// Serveur de démonstration FOSSGIS (OSRM, profil à pied) : usage léger, aucune garantie de disponibilité.
// Sur ce serveur, « driving » est le nom du service ; le profil à pied est choisi par « routed-foot ».
async function route(a: P, b: P, shape: boolean) {
  const url = `https://routing.openstreetmap.de/routed-foot/route/v1/driving/${a.lon},${a.lat};${b.lon},${b.lat}?${shape ? "overview=full&geometries=geojson" : "overview=false"}`;
  const res = await fetch(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(8000) }).catch(() => null);
  const data = res && res.ok ? await res.json().catch(() => null) : null;
  const r = data?.code === "Ok" ? data.routes?.[0] : null;
  return r ? {
    distance_m: Math.round(r.distance), duration_s: Math.round(r.duration),
    shape: Array.isArray(r.geometry?.coordinates) ? (r.geometry.coordinates as Shape).map(([x, y]) => [Number(x.toFixed(5)), Number(y.toFixed(5))] as [number, number]) : undefined,
  } : null;
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return respond(async () => {
    const started = Date.now();
    const { sb } = await tripContext(req, id);
    const body = await req.json().catch(() => ({}));
    const pairs: { from: string; to: string }[] = (Array.isArray(body.pairs) ? body.pairs : [])
      .filter((p: { from?: unknown; to?: unknown }) => typeof p?.from === "string" && typeof p?.to === "string").slice(0, MAX_PAIRS);
    const wantShape = body.shapes === true;
    if (pairs.length === 0) throw new HttpError(400, "Aucune paire à calculer.");

    const ids = [...new Set(pairs.flatMap((p) => [p.from, p.to]))];
    const { data: locs } = await sb.from("locations").select("activity_id,lat,lon").eq("trip_id", id).in("activity_id", ids);
    const at = new Map((locs ?? []).map((l) => [l.activity_id as string, l as P] as const));
    const legs: { from: string; to: string; km: number; minutes: number | null; path?: Shape }[] = [];
    const km = (m: number) => Math.round(m / 100) / 10;

    // Premier passage : les trajets trop longs pour la marche se règlent sans réseau ; les autres sont à chercher en cache.
    const walk: { from: string; to: string; a: P; b: P; straight: number; key: string }[] = [];
    for (const p of pairs) {
      const a = at.get(p.from), b = at.get(p.to);
      if (!a || !b) continue;
      const straight = haversine(a, b);
      if (straight > MAX_FOOT_M) { legs.push({ from: p.from, to: p.to, km: km(straight), minutes: null }); continue; }
      walk.push({ from: p.from, to: p.to, a, b, straight, key: `foot:${a.lat.toFixed(5)},${a.lon.toFixed(5)};${b.lat.toFixed(5)},${b.lon.toFixed(5)}` });
    }

    // Une requête par lot de 40 clés au lieu d'une lecture par paire (l'URL de PostgREST a une longueur limitée).
    const chunks: string[][] = [];
    const keys = [...new Set(walk.map((w) => w.key))];
    for (let i = 0; i < keys.length; i += CACHE_CHUNK) chunks.push(keys.slice(i, i + CACHE_CHUNK));
    const cache = new Map<string, { distance_m: number; duration_s: number }>();
    for (const rows of await Promise.all(chunks.map((c) => sb.from("travel_legs").select("key,distance_m,duration_s").eq("trip_id", id).in("key", c)))) {
      for (const r of rows.data ?? []) cache.set(r.key as string, r);
    }

    let fetched = false;
    let remaining = 0;
    for (const w of walk) {
      const hit = cache.get(w.key);
      const known = shapes.get(w.key);
      if (hit && (!wantShape || known)) {
        legs.push({ from: w.from, to: w.to, km: km(hit.distance_m), minutes: Math.max(1, Math.round(hit.duration_s / 60)), ...(wantShape ? { path: known } : {}) });
        continue;
      }
      if (Date.now() - started > BUDGET_MS) { remaining++; continue; }
      if (fetched) await sleep(1100);
      fetched = true;
      const r = await route(w.a, w.b, wantShape);
      if (!r && hit) { legs.push({ from: w.from, to: w.to, km: km(hit.distance_m), minutes: Math.max(1, Math.round(hit.duration_s / 60)) }); continue; }
      if (!r) { legs.push({ from: w.from, to: w.to, km: km(w.straight), minutes: null }); continue; }
      if (r.shape) {
        if (shapes.size >= SHAPES_MAX) shapes.delete(shapes.keys().next().value as string);
        shapes.set(w.key, r.shape);
      }
      if (!hit) await sb.from("travel_legs").upsert({ trip_id: id, key: w.key, distance_m: r.distance_m, duration_s: r.duration_s, source: "osrm-foot" });
      cache.set(w.key, { distance_m: r.distance_m, duration_s: r.duration_s });
      legs.push({ from: w.from, to: w.to, km: km(r.distance_m), minutes: Math.max(1, Math.round(r.duration_s / 60)), ...(r.shape ? { path: r.shape } : {}) });
    }
    return { legs, remaining };
  });
}
