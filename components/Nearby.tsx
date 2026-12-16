"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Beer, Coffee, Landmark, Star, Utensils, type LucideIcon } from "lucide-react";
import { supabase, ensureSession, friendlyError, input } from "@/lib/supabase";
import { nearbySearch, type NearbyKind, type NearbyReply } from "@/lib/placePhotos";

type Anchor = { id: string; name: string; city: string | null };

const KINDS: [NearbyKind, string, LucideIcon][] = [
  ["restaurant", "Restaurants", Utensils],
  ["cafe", "Cafés et douceurs", Coffee],
  ["sight", "À voir et activités", Landmark],
  ["bar", "Bars et izakayas", Beer],
];
const RADII: [number, string][] = [[500, "500 m"], [1000, "1 km"], [2000, "2 km"]];

const distance = (m: number) => (m < 1000 ? `${Math.max(10, Math.round(m / 10) * 10)} m` : `${(m / 1000).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} km`);

// Onglet « À proximité » : bonnes adresses autour d'une envie, d'après Google Maps (note ≥ 4,0 avec au moins 30 avis).
// Chaque clic sur un type lance une recherche payante côté Google (quota par voyage) ; les réponses restent en mémoire de l'onglet.
export default function Nearby({ tripId }: { tripId: string }) {
  const [anchors, setAnchors] = useState<Anchor[] | null>(null);
  const [anchor, setAnchor] = useState("");
  const [radius, setRadius] = useState(1000);
  const [kind, setKind] = useState<NearbyKind | null>(null);
  const [reply, setReply] = useState<NearbyReply | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const memo = useRef(new Map<string, NearbyReply>());
  const latest = useRef(0);

  useEffect(() => {
    let gone = false;
    ensureSession()
      .then(async () => {
        const sb = supabase();
        const [a, l] = await Promise.all([
          sb.from("activities").select("id,name,city").eq("trip_id", tripId).order("name"),
          sb.from("locations").select("activity_id").eq("trip_id", tripId),
        ]);
        if (gone) return;
        if (a.error ?? l.error) return setError(friendlyError((a.error ?? l.error)!.message));
        const placed = new Set((l.data ?? []).map((x) => x.activity_id as string));
        const list = (a.data ?? []).filter((x) => placed.has(x.id)) as Anchor[];
        setAnchors(list);
        setAnchor((cur) => cur || list[0]?.id || "");
      })
      .catch((e) => !gone && setError(friendlyError(e.message)));
    return () => { gone = true; };
  }, [tripId]);

  async function search(k: NearbyKind, r = radius, a = anchor) {
    if (!a) return;
    setKind(k);
    setError("");
    const key = `${a}|${r}|${k}`;
    const hit = memo.current.get(key);
    if (hit) return setReply(hit);
    const ticket = ++latest.current;
    setBusy(true);
    setReply(null);
    try {
      const out = await nearbySearch(tripId, { activityId: a, radius: r, kind: k });
      if (ticket !== latest.current) return;
      if (out.places) memo.current.set(key, out);
      setReply(out);
    } catch (e) {
      if (ticket === latest.current) setError(friendlyError(e instanceof Error ? e.message : "Erreur"));
    } finally {
      if (ticket === latest.current) setBusy(false);
    }
  }

  if (anchors === null) return <p className="text-sm">{error || "Chargement…"}</p>;
  if (anchors.length === 0) {
    return (
      <div className="japan-panel space-y-2 p-4 text-sm sm:p-6">
        <p>Aucune envie n&apos;a encore de position sur la carte : « À proximité » cherche autour d&apos;un lieu précis.</p>
        <p><Link href={`/trip/${tripId}/carte`} className="underline">Ouvrir la carte et géolocaliser les envies</Link></p>
        {error && <p role="alert" className="text-red-700">{error}</p>}
      </div>
    );
  }

  const current = anchors.find((a) => a.id === anchor);
  return (
    <section aria-label="À proximité" className="space-y-4">
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_auto]">
        <select value={anchor} aria-label="Autour de" className={input}
          onChange={(e) => { setAnchor(e.target.value); setReply(null); setKind(null); }}>
          {anchors.map((a) => <option key={a.id} value={a.id}>Autour de : {a.name}{a.city ? ` (${a.city})` : ""}</option>)}
        </select>
        <select value={radius} aria-label="Rayon" className={input + " sm:w-auto"}
          onChange={(e) => { const r = Number(e.target.value); setRadius(r); if (kind) search(kind, r); }}>
          {RADII.map(([v, l]) => <option key={v} value={v}>Rayon : {l}</option>)}
        </select>
      </div>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Type de lieu">
        {KINDS.map(([k, name, Icon]) => (
          <button key={k} type="button" aria-pressed={kind === k} disabled={busy} onClick={() => search(k)}
            className={`inline-flex items-center gap-1.5 rounded-full border px-4 py-1.5 text-sm font-medium transition disabled:opacity-60 ${kind === k ? "border-red-800 bg-red-800 text-white" : "border-[#f3dad5] bg-white hover:bg-[#fff3f6]"}`}>
            <Icon size={16} />{name}
          </button>
        ))}
      </div>
      {!kind && <p className="text-sm opacity-80">Choisis un type de lieu pour voir les meilleures adresses autour de « {current?.name} ».</p>}
      {busy && <p className="text-sm" role="status">Recherche en cours…</p>}
      {error && <p role="alert" className="text-red-700">{error}</p>}
      {reply && !reply.enabled && (
        <p role="status" className="text-sm">
          Cette fonction n&apos;est pas activée : elle demande une clé Google Places côté serveur (voir la section « Clés Google » de TUTO.md).
        </p>
      )}
      {reply?.enabled && reply.reason && <p role="alert" className="text-sm text-red-700">{reply.message ?? "Recherche impossible pour l'instant."}</p>}
      {reply?.places && (
        <div className="rounded-2xl border border-stone-300/80 bg-white/80 p-3 sm:p-4">
          {/* Attribution Google exigée quand ses données s'affichent hors d'une carte Google : texte « Google Maps » (gris #5E5E5E, non traduit). */}
          <p translate="no" className="mb-2 whitespace-nowrap text-[13px] text-[#5E5E5E]" style={{ fontFamily: "Roboto, system-ui, sans-serif" }}>Google Maps</p>
          {reply.places.length === 0 ? (
            <p className="text-sm">Rien d&apos;assez bien noté dans ce rayon (note d&apos;au moins 4,0 avec 30 avis). Élargis le rayon ou change de type.</p>
          ) : (
            <ol className="divide-y divide-stone-200">
              {reply.places.map((p) => (
                <li key={p.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2.5">
                  <div className="min-w-0">
                    <a href={p.mapsUri} target="_blank" rel="noopener noreferrer" className="font-medium underline underline-offset-2">{p.name}</a>
                    {p.type && <span className="ml-2 text-sm opacity-70">{p.type}</span>}
                  </div>
                  <p className="flex items-center gap-3 text-sm">
                    <span className="inline-flex items-center gap-1"><Star size={14} className="text-[#ffb21f]" fill="#ffb21f" />
                      {p.rating.toLocaleString("fr-FR", { minimumFractionDigits: 1 })} <span className="opacity-70">({p.reviews.toLocaleString("fr-FR")} avis)</span></span>
                    {p.price && <span>{p.price}</span>}
                    <span className="opacity-70">à {distance(p.distance_m)}</span>
                  </p>
                </li>
              ))}
            </ol>
          )}
        </div>
      )}
    </section>
  );
}
