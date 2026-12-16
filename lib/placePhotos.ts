// Côté navigateur : photos Google des envies et recherche « À proximité » (route /api/trips/[id]/places).
// Les réponses ne sont gardées qu'en mémoire de la page (jamais dans localStorage ni en base) : Google n'autorise pas à
// conserver ses photos ni leurs adresses, qui expirent. Recharger la page redemande donc les photos visibles.
import { supabase } from "@/lib/supabase";

export type GoogleAuthor = { name: string; uri: string | null };
export type GooglePhoto = { uri: string; authors: GoogleAuthor[]; mapsUri: string };
export type NearbyPlace = { id: string; name: string; type: string | null; rating: number; reviews: number; price: string | null; distance_m: number; mapsUri: string };
export type NearbyKind = "restaurant" | "cafe" | "sight" | "bar";
export type NearbyReply = { enabled: boolean; reason?: string; message?: string; places?: NearbyPlace[]; radius?: number; around?: string };
type PhotosReply = { enabled: boolean; limited?: boolean; reason?: string; photos?: Record<string, GooglePhoto | null> };

async function post<T>(tripId: string, body: unknown): Promise<T> {
  const { data } = await supabase().auth.getSession();
  const res = await fetch(`/api/trips/${tripId}/places`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session?.access_token}` },
    body: JSON.stringify(body),
  });
  const out = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(out.error ?? "Erreur");
  return out as T;
}

const MAX_BATCH = 10;
const FLUSH_MS = 40;
const PAUSE_MS = 10 * 60 * 1000;

const cache = new Map<string, GooglePhoto | null>();
const waiting = new Map<string, { tripId: string; activityId: string; resolvers: ((p: GooglePhoto | null) => void)[] }>();
let timer: ReturnType<typeof setTimeout> | undefined;
// « off » : pas de clé ou réglage refusé (inutile de redemander tant que la page reste ouverte). « pausedUntil » : budget du jour atteint.
let off = false;
let pausedUntil = 0;

async function flush() {
  timer = undefined;
  const batch = [...waiting.entries()];
  waiting.clear();
  const byTrip = new Map<string, typeof batch>();
  for (const e of batch) byTrip.set(e[1].tripId, [...(byTrip.get(e[1].tripId) ?? []), e]);
  for (const [tripId, entries] of byTrip) {
    for (let i = 0; i < entries.length; i += MAX_BATCH) {
      const chunk = entries.slice(i, i + MAX_BATCH);
      const done = (key: string, p: GooglePhoto | null | undefined, remember: boolean) => {
        const entry = chunk.find(([k]) => k === key)![1];
        if (remember && p !== undefined) cache.set(key, p);
        entry.resolvers.forEach((r) => r(p ?? null));
      };
      try {
        const reply = await post<PhotosReply>(tripId, { action: "photos", ids: chunk.map(([, e]) => e.activityId) });
        if (!reply.enabled || reply.reason === "config" || reply.reason === "migration") off = true;
        if (reply.limited || reply.reason === "quota") pausedUntil = Date.now() + PAUSE_MS;
        for (const [key, entry] of chunk) {
          const p = reply.photos?.[entry.activityId];
          done(key, p, !off && p !== undefined);
        }
      } catch {
        for (const [key] of chunk) done(key, null, false);
      }
    }
  }
}

// Photo Google d'une envie, ou null (pas de clé, lieu introuvable, budget atteint…) : l'appelant utilise alors son repli.
// `signature` (nom|lieu|ville) change quand l'envie est modifiée, ce qui invalide la photo gardée en mémoire.
export function googlePhoto(tripId: string, activityId: string, signature: string): Promise<GooglePhoto | null> {
  const key = `${activityId}|${signature}`;
  if (off || Date.now() < pausedUntil) return Promise.resolve(null);
  if (cache.has(key)) return Promise.resolve(cache.get(key) ?? null);
  return new Promise((resolve) => {
    const entry = waiting.get(key);
    if (entry) entry.resolvers.push(resolve);
    else waiting.set(key, { tripId, activityId, resolvers: [resolve] });
    timer ??= setTimeout(flush, FLUSH_MS);
  });
}

export const nearbySearch = (tripId: string, q: { activityId: string; radius: number; kind: NearbyKind }) =>
  post<NearbyReply>(tripId, { action: "nearby", ...q });
