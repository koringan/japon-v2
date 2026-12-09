import { respond, tripContext, HttpError } from "@/lib/server/context";

export const maxDuration = 60;

const UA = "JapanTripPlanner/1.0 (private trip planner)";
const MAX_FOOT_M = 3000;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
type P = { lat: number; lon: number };

function haversine(a: P, b: P) {
  const rad = (x: number) => (x * Math.PI) / 180;
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lon - a.lon) / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(h));
}

// Serveur de démonstration FOSSGIS (OSRM, profil à pied) : usage léger, aucune garantie de disponibilité.
// Sur ce serveur, « driving » est le nom du service ; le profil à pied est choisi par « routed-foot ».
async function route(a: P, b: P) {
  const url = `https://routing.openstreetmap.de/routed-foot/route/v1/driving/${a.lon},${a.lat};${b.lon},${b.lat}?overview=false`;
  const res = await fetch(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(8000) }).catch(() => null);
  const data = res && res.ok ? await res.json().catch(() => null) : null;
  const r = data?.code === "Ok" ? data.routes?.[0] : null;
  return r ? { distance_m: Math.round(r.distance), duration_s: Math.round(r.duration) } : null;
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return respond(async () => {
    const { sb } = await tripContext(req, id);
    const body = await req.json().catch(() => ({}));
    const pairs: { from: string; to: string }[] = (Array.isArray(body.pairs) ? body.pairs : [])
      .filter((p: { from?: unknown; to?: unknown }) => typeof p?.from === "string" && typeof p?.to === "string").slice(0, 40);
    if (pairs.length === 0) throw new HttpError(400, "Aucune paire à calculer.");

    const ids = [...new Set(pairs.flatMap((p) => [p.from, p.to]))];
    const { data: locs } = await sb.from("locations").select("activity_id,lat,lon").eq("trip_id", id).in("activity_id", ids);
    const at = new Map((locs ?? []).map((l) => [l.activity_id as string, l as P] as const));
    const legs: { from: string; to: string; km: number; minutes: number | null }[] = [];
    let fetched = false;

    for (const p of pairs) {
      const a = at.get(p.from), b = at.get(p.to);
      if (!a || !b) continue;
      const straight = haversine(a, b);
      const km = (m: number) => Math.round(m / 100) / 10;
      if (straight > MAX_FOOT_M) { legs.push({ from: p.from, to: p.to, km: km(straight), minutes: null }); continue; }
      const key = `foot:${a.lat.toFixed(5)},${a.lon.toFixed(5)};${b.lat.toFixed(5)},${b.lon.toFixed(5)}`;
      const { data: hit } = await sb.from("travel_legs").select("distance_m,duration_s").eq("trip_id", id).eq("key", key).maybeSingle();
      if (hit) { legs.push({ from: p.from, to: p.to, km: km(hit.distance_m), minutes: Math.max(1, Math.round(hit.duration_s / 60)) }); continue; }
      if (fetched) await sleep(1100);
      fetched = true;
      const r = await route(a, b);
      if (!r) { legs.push({ from: p.from, to: p.to, km: km(straight), minutes: null }); continue; }
      await sb.from("travel_legs").upsert({ trip_id: id, key, distance_m: r.distance_m, duration_s: r.duration_s, source: "osrm-foot" });
      legs.push({ from: p.from, to: p.to, km: km(r.distance_m), minutes: Math.max(1, Math.round(r.duration_s / 60)) });
    }
    return { legs };
  });
}
