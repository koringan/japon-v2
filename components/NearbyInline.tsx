"use client";
import { useEffect, useState } from "react";
import { Beer, Coffee, ExternalLink, Landmark, RotateCw, Star, Utensils, type LucideIcon } from "lucide-react";
import { supabase, friendlyError } from "@/lib/supabase";
import { geocodeActivity, sleep } from "@/lib/geocode";
import { mapsNearbyUrl, mapsSearchUrl } from "@/lib/maps";
import { nearbySearch } from "@/lib/placePhotos";
import type { NearbyKind, NearbyReply } from "@/lib/nearby";

type Anchor = { id: string; name: string; place: string | null; city: string | null };

const KINDS: [NearbyKind, string, LucideIcon][] = [
  ["restaurant", "Restaurants", Utensils],
  ["cafe", "Cafés", Coffee],
  ["sight", "À voir", Landmark],
  ["bar", "Bars", Beer],
];
const RADII: [number, string][] = [[300, "300 m"], [500, "500 m"], [1000, "1 km"]];

const distance = (m: number) => (m < 1000 ? `${Math.max(10, Math.round(m / 10) * 10)} m` : `${(m / 1000).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} km`);

// Réponses gardées en mémoire de la page : rouvrir une envie ou revenir sur un type ne relance pas de recherche.
const memo = new Map<string, NearbyReply>();
// Nominatim : 1 requête par seconde au maximum, même si plusieurs envies sont ouvertes presque en même temps.
let geocodeChain: Promise<unknown> = Promise.resolve();
const geocodeLater = <T,>(fn: () => Promise<T>) => {
  const run = geocodeChain.then(fn);
  geocodeChain = run.catch(() => undefined).then(() => sleep(1100));
  return run;
};

class Failure extends Error {}

// L'envie a-t-elle une position ? Sinon on la cherche maintenant (Nominatim, comme le bouton « Géolocaliser » de la carte).
async function ensurePosition(tripId: string, a: Anchor) {
  const { data } = await supabase().from("locations").select("activity_id").eq("activity_id", a.id).maybeSingle();
  if (!data) {
    const found = await geocodeLater(() => geocodeActivity(tripId, a.id, [a.place || a.name, a.city].filter(Boolean).join(", "))).catch(() => false);
    if (!found) throw new Failure(`Position introuvable pour « ${a.name} » : précise le lieu ou l'adresse dans l'envie (Modifier).`);
  }
}

async function fetchNearby(tripId: string, a: Anchor, kind: NearbyKind, radius: number) {
  // L'adresse fait partie de la clé : une envie modifiée ne ressert pas les anciens résultats.
  const key = `${a.id}|${a.name}|${a.place}|${a.city}|${radius}|${kind}`;
  const hit = memo.get(key);
  if (hit) return hit;
  await ensurePosition(tripId, a);
  const out = await nearbySearch(tripId, { activityId: a.id, radius, kind });
  memo.set(key, out);
  return out;
}

function Panel({ tripId, anchor }: { tripId: string; anchor: Anchor }) {
  const [kind, setKind] = useState<NearbyKind>("restaurant");
  const [radius, setRadius] = useState(500);
  const [attempt, setAttempt] = useState(0);
  const key = `${anchor.id}|${anchor.name}|${anchor.place}|${anchor.city}|${radius}|${kind}|${attempt}`;
  // Le résultat porte la clé de la recherche qui l'a produit : « en cours » se déduit par comparaison, sans setState dans l'effet.
  const [done, setDone] = useState<{ key: string; reply?: NearbyReply; error?: string } | null>(null);
  const current = done?.key === key ? done : null;

  useEffect(() => {
    let live = true;
    fetchNearby(tripId, anchor, kind, radius)
      .then((reply) => live && setDone({ key, reply }))
      .catch((e) => live && setDone({ key, error: e instanceof Failure ? e.message : friendlyError(e instanceof Error ? e.message : "Erreur") }));
    return () => { live = false; };
    // `anchor` est un nouvel objet à chaque rendu de la carte : seuls ses champs comptent.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tripId, anchor.id, anchor.name, anchor.place, anchor.city, kind, radius, key]);
  const mapsHref = mapsNearbyUrl(kind, { name: anchor.name, place: anchor.place, city: anchor.city });
  const kindName = KINDS.find(([k]) => k === kind)?.[1] ?? "";

  const reply = current?.reply;
  return (
    <div className="mt-2 space-y-3">
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Type de lieu">
        {KINDS.map(([k, name, Icon]) => (
          <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)}
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm font-medium transition ${kind === k ? "border-red-800 bg-red-800 text-white" : "border-[#f3dad5] bg-white hover:bg-[#fff3f6]"}`}>
            <Icon size={14} />{name}
          </button>
        ))}
        <select value={radius} aria-label="Rayon" onChange={(e) => setRadius(Number(e.target.value))}
          className="nb-radius ml-auto rounded-full border border-[#f3dad5] bg-white px-3 py-1 text-sm">
          {RADII.map(([v, l]) => <option key={v} value={v}>Rayon : {l}</option>)}
        </select>
      </div>
      <a href={mapsHref} target="_blank" rel="noopener noreferrer"
        className="inline-flex items-center gap-1.5 rounded-full border border-[#f3dad5] bg-white px-3 py-1 text-sm font-medium underline-offset-2 hover:bg-[#fff3f6]">
        {kindName} autour : voir sur Google Maps <ExternalLink size={13} />
      </a>
      {!current && <p className="text-sm" role="status">Recherche en cours…</p>}
      {current?.error && (
        <div role="alert" className="space-y-1.5 text-sm">
          <p className="text-red-700">{current.error}</p>
          <p>
            <button type="button" onClick={() => setAttempt((n) => n + 1)} className="inline-flex items-center gap-1.5 underline underline-offset-2">
              <RotateCw size={13} />Réessayer
            </button>
            <span className="opacity-70"> · ou ouvre la recherche dans Google Maps (bouton ci-dessus).</span>
          </p>
        </div>
      )}
      {reply?.note && <p className="text-sm text-amber-800">{reply.note}</p>}
      {reply && (reply.places.length === 0 ? (
        <p className="text-sm">Rien de référencé dans ce rayon. Élargis le rayon ou change de type.</p>
      ) : (
        <ol className="divide-y divide-stone-200 rounded-xl bg-white/80 px-3">
          {reply.places.map((p) => (
            <li key={p.id} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 py-2 text-sm">
              <div className="min-w-0">
                {reply.source === "google" && p.mapsUri
                  ? <a href={p.mapsUri} target="_blank" rel="noopener noreferrer" className="font-medium underline underline-offset-2">{p.name}</a>
                  : <a href={mapsSearchUrl({ name: p.name, city: anchor.city })} target="_blank" rel="noopener noreferrer" className="font-medium underline underline-offset-2">{p.name}</a>}
                {p.type && <span className="ml-2 opacity-70">{p.type}</span>}
                {p.altName && <span lang="ja" className="block text-xs opacity-60">{p.altName}</span>}
              </div>
              <p className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
                {p.rating != null && (
                  <span className="inline-flex items-center gap-1"><Star size={13} className="text-[#ffb21f]" fill="#ffb21f" />
                    {p.rating.toLocaleString("fr-FR", { minimumFractionDigits: 1 })}{p.reviews != null && <span className="opacity-70"> ({p.reviews.toLocaleString("fr-FR")})</span>}</span>
                )}
                {p.price && <span>{p.price}</span>}
                <span className="opacity-70">à {distance(p.distance_m)}</span>
                {reply.source === "osm" && (
                  <a href={p.mapsUri ?? mapsSearchUrl({ name: p.name, city: anchor.city })} target="_blank" rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 underline underline-offset-2">Avis <ExternalLink size={12} /></a>
                )}
                {p.website && <a href={p.website} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">Site</a>}
              </p>
            </li>
          ))}
        </ol>
      ))}
      {reply?.source === "osm" && (
        <p className="text-xs opacity-70">
          Données © OpenStreetMap contributors. OpenStreetMap n&apos;a pas de notes : « Avis » ouvre la fiche dans Google Maps pour juger sur pièces.
          {kind === "sight" ? " Les lieux à voir bien documentés (Wikipédia) passent en premier ; le reste est trié par distance." : " Trié par distance."}
        </p>
      )}
      {reply?.source === "google" && (
        <p translate="no" className="whitespace-nowrap text-[13px] text-[#5E5E5E]" style={{ fontFamily: "Roboto, system-ui, sans-serif" }}>Google Maps</p>
      )}
    </div>
  );
}

// Bloc « À proximité » d'une envie : restaurants, cafés, lieux à voir et bars autour de son adresse. Rien n'est demandé tant que le bloc est fermé.
export default function NearbyInline({ tripId, activity }: { tripId: string; activity: Anchor }) {
  const [open, setOpen] = useState(false);
  return (
    <details onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className="cursor-pointer text-sm">À proximité : restaurants, cafés, lieux à voir</summary>
      {open && <Panel tripId={tripId} anchor={activity} />}
    </details>
  );
}
