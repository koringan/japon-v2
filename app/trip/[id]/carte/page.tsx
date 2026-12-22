"use client";
import { Suspense, useCallback, useEffect, useState } from "react";
import { useParams, useSearchParams } from "next/navigation";
import Link from "next/link";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { supabase, ensureSession, friendlyError, input, button } from "@/lib/supabase";
import { CATEGORIES, STATUSES, label } from "@/lib/activities";
import { mapsSearchUrl } from "@/lib/maps";
import { geocodeActivity, sleep } from "@/lib/geocode";
import ErrorToast from "@/components/ErrorToast";
import PageHero from "@/components/PageHero";
import TripMap from "@/components/maps/TripMap";
import type { MapMarker, MapPoint } from "@/components/maps/types";
import PageFooterArt from "@/components/PageFooterArt";
import { cacheGet, useCacheSnapshot } from "@/lib/pageCache";
import { fetchLatestVersionContent } from "@/lib/versionContent";

type Person = { id: string; display_name: string; color: string };
type Activity = { id: string; author_id: string; name: string; city: string | null; place: string | null; category: string; status: string };
type Loc = { activity_id: string; lat: number; lon: number; label: string | null; opening_hours: string | null; source: string; status: string };
type Day = { id: string; day_date: string };
type Item = { day_id: string; slot: string; activity_id: string | null };

const SLOT_ORDER = ["matin", "midi", "apres_midi", "soir"];

function Carte() {
  const { id } = useParams<{ id: string }>();
  // Données déjà vues pendant la session : affichées tout de suite, puis rafraîchies par load().
  const [seen] = useState(() => cacheGet<{ people: Person[]; acts: Activity[]; locs: Loc[]; days: Day[]; items: Item[] }>(`carte:${id}`));
  const [loaded, setLoaded] = useState(Boolean(seen));
  const [people, setPeople] = useState<Person[]>(seen?.people ?? []);
  const [acts, setActs] = useState<Activity[]>(seen?.acts ?? []);
  const [locs, setLocs] = useState<Loc[]>(seen?.locs ?? []);
  const [days, setDays] = useState<Day[]>(seen?.days ?? []);
  const [items, setItems] = useState<Item[]>(seen?.items ?? []);
  const [f, setF] = useState({ category: "", city: "", author: "", status: "" });
  // Jour demandé par un lien (?jour=AAAA-MM-JJ), jusqu'à ce qu'on en choisisse un autre dans la liste.
  const jour = useSearchParams().get("jour") ?? "";
  const [picked, setPicked] = useState<{ jour: string; day: string } | null>(null);
  const day = picked?.jour === jour ? picked.day : days.find((d) => d.day_date === jour)?.id ?? "";
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");
  const [loadError, setLoadError] = useState("");
  const [locating, setLocating] = useState(false);

  const load = useCallback(async () => {
    const sb = supabase();
    // Tout part en même temps, programme compris (jours et créneaux imbriqués dans une seule requête).
    const [p, a, l, c] = await Promise.all([
      sb.from("participants").select("id,display_name,color").eq("trip_id", id),
      sb.from("activities").select("id,author_id,name,city,place,category,status").eq("trip_id", id).order("created_at"),
      sb.from("locations").select("*").eq("trip_id", id),
      fetchLatestVersionContent<Day, Item>(sb, id, "id,day_date", "day_id,slot,activity_id"),
    ]);
    const err = p.error ?? a.error ?? l.error ?? c.error;
    // Une coupure passagère ne doit pas vider la carte : on garde ce qui est affiché.
    if (err) return setLoadError(friendlyError(err.message));
    setLoadError("");
    setPeople(p.data ?? []);
    setActs(a.data ?? []);
    setLocs(l.data ?? []);
    setDays(c.days);
    setItems(c.items);
    setLoaded(true);
  }, [id]);

  useEffect(() => {
    const sb = supabase();
    let ch: RealtimeChannel | undefined;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // Plusieurs événements d'affilée ne déclenchent qu'un seul rechargement.
    const reload = () => {
      clearTimeout(timer);
      timer = setTimeout(load, 400);
    };
    ensureSession()
      .then(async () => {
        await load();
        if (cancelled) return;
        ch = sb.channel(`carte-${id}`);
        for (const table of ["activities", "locations", "itinerary_versions"]) {
          ch.on("postgres_changes", { event: "*", schema: "public", table, filter: `trip_id=eq.${id}` }, reload);
        }
        ch.subscribe();
      })
      .catch((e) => setError(friendlyError(e.message)));
    return () => {
      cancelled = true;
      clearTimeout(timer);
      if (ch) sb.removeChannel(ch);
    };
  }, [id, load]);

  useCacheSnapshot(`carte:${id}`, { people, acts, locs, days, items }, loaded);

  const cities = [...new Set(acts.map((a) => a.city).filter(Boolean))] as string[];
  // Étapes de la journée choisie, dans l'ordre : c'est leur rang qui numérote les repères.
  const stops = items.filter((i) => i.day_id === day && i.activity_id)
    .sort((a, b) => SLOT_ORDER.indexOf(a.slot) - SLOT_ORDER.indexOf(b.slot)).map((i) => i.activity_id as string);
  const stepOf = (aid: string) => stops.flatMap((x, n) => (x === aid ? [n + 1] : [])).join("·") || undefined;
  // Les étapes du jour restent visibles même si un filtre les écarterait.
  const shown = acts.filter((a) => stops.includes(a.id) || ((!f.category || a.category === f.category) && (!f.city || a.city === f.city) &&
    (!f.author || a.author_id === f.author) && (!f.status || a.status === f.status)));
  const locOf = (aid: string) => locs.find((l) => l.activity_id === aid);
  const placed = shown.filter((a) => locOf(a.id));
  // Avec une journée choisie, la liste sous la carte ne montre que ses étapes, dans l'ordre.
  const listed = day ? [...new Set(stops)].map((x) => acts.find((a) => a.id === x)).filter((a): a is Activity => !!a) : placed;
  const missing = acts.filter((a) => !locOf(a.id));

  async function patch(aid: string, values: Record<string, unknown>) {
    const { error } = await supabase().from("locations").update({ ...values, updated_at: new Date().toISOString() }).eq("activity_id", aid);
    if (error) setError(friendlyError(error.message));
    else load();
  }

  const mapMarkers: MapMarker[] = placed.map((a) => {
    const l = locOf(a.id)!;
    return {
      id: a.id, lat: l.lat, lon: l.lon,
      color: people.find((p) => p.id === a.author_id)?.color ?? "#555555",
      category: a.category, step: stepOf(a.id), faded: Boolean(day) && !stops.includes(a.id),
      popup: `${a.name} · ${label(CATEGORIES, a.category)} · position ${l.status === "verified" ? "vérifiée" : "estimée"}`,
    };
  });
  const dayLine: MapPoint[] = stops.map(locOf)
    .filter((l): l is Loc => !!l)
    .map((l) => ({ lat: l.lat, lon: l.lon }));

  // Nominatim : 1 requête par seconde au maximum, depuis le navigateur (en-tête Referer), résultats conservés en base (lib/geocode.ts).
  async function geocode() {
    if (locating) return; // un second clic doublerait les requêtes vers Nominatim (limite : 1 par seconde)
    setLocating(true);
    setError("");
    const failed: string[] = [];
    for (let n = 0; n < missing.length; n++) {
      const a = missing[n];
      setProgress(`Géolocalisation ${n + 1}/${missing.length} : ${a.name}`);
      const q = [a.place || a.name, a.city].filter(Boolean).join(", ");
      try {
        if (!(await geocodeActivity(id, a.id, q))) failed.push(a.name);
      } catch {
        failed.push(a.name);
      }
      if (n < missing.length - 1) await sleep(1100);
    }
    setProgress(failed.length ? `Introuvables : ${failed.join(", ")}. Précise le lieu ou l'adresse dans l'envie.` : "Géolocalisation terminée.");
    setLocating(false);
    load();
  }

  const filters: [keyof typeof f, string, readonly (readonly [string, string])[]][] = [
    ["category", "Catégorie", CATEGORIES],
    ["city", "Ville", cities.map((c) => [c, c] as const)],
    ["author", "Participant", people.map((p) => [p.id, p.display_name] as const)],
    ["status", "Statut", STATUSES],
  ];

  return (
    <>
    <PageHero title="Carte" subtitle={placed.length ? `${placed.length} lieu${placed.length > 1 ? "x" : ""} sur la carte` : "Repérez vos envies sur la carte"} />
    <main className="scrapbook-page scrapbook-map mx-auto w-full max-w-7xl space-y-5 px-4 py-6 sm:px-6 lg:px-8">
      <Link href={`/trip/${id}`} className="mk-back">← Retour au voyage</Link>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {filters.map(([k, name, opts]) => (
          <select key={k} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} className={input} aria-label={name}>
            <option value="">{name} : {k === "author" || k === "status" ? "tous" : "toutes"}</option>
            {opts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <select value={day} onChange={(e) => setPicked({ jour, day: e.target.value })} className={input + " sm:w-auto"} aria-label="Trajet du jour">
          <option value="">Trajet du jour : aucun</option>
          {days.map((d) => (
            <option key={d.id} value={d.id}>
              {new Date(d.day_date + "T00:00:00").toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "short" })}
            </option>
          ))}
        </select>
        {missing.length > 0 && <button className={button} disabled={locating} onClick={geocode}>Géolocaliser {missing.length} envie(s)</button>}
        <span className="text-sm" role="status">{progress}</span>
      </div>
      <TripMap markers={mapMarkers} line={dayLine}
        onMarkerMoved={(aid, lat, lon) => patch(aid, { lat, lon, source: "manual", status: "verified" })} />
      <p className="text-xs opacity-70">
        Les repères ont la couleur de leur auteur et l&apos;icône de leur catégorie ; glisse un repère pour corriger sa position. Pour un jour choisi,
        les étapes sont numérotées dans l&apos;ordre et reliées en ligne droite : ce n&apos;est pas un itinéraire.
      </p>
      <ul className="space-y-2">
        {listed.map((a) => {
          const l = locOf(a.id);
          const step = stepOf(a.id);
          return (
            <li key={a.id} className="space-y-1 text-sm">
              <p className="font-medium">{step && <span className="step-no">{step}</span>}{a.name}</p>
              {!l && <p>Pas encore de position : utilise « Géolocaliser ».</p>}
              {l?.label && <p className="opacity-70">{l.label}</p>}
              <p>
                <a href={mapsSearchUrl({ name: a.name, place: a.place, city: a.city, manual: l?.source === "manual" ? { lat: l.lat, lon: l.lon } : undefined })}
                  target="_blank" rel="noopener noreferrer" className="underline">Ouvrir dans Google Maps</a>
              </p>
              {l && <p>
                Position {l.status === "verified" ? "vérifiée" : "estimée (à confirmer)"}
                {l.status !== "verified" && <button className="ml-2 underline" onClick={() => patch(a.id, { status: "verified" })}>Confirmer</button>}
              </p>}
              {l?.opening_hours && <p>Horaires (OpenStreetMap, non vérifiés) : {l.opening_hours}</p>}
            </li>
          );
        })}
      </ul>
      {missing.length > 0 && <p className="text-sm">Position non disponible : {missing.map((a) => a.name).join(", ")}</p>}
      <ErrorToast message={error || loadError} onClose={() => { setError(""); setLoadError(""); }} onRetry={!error && loadError ? load : undefined} />
    </main>
    <PageFooterArt />
    </>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<><PageHero title="Carte" /><main className="mx-auto max-w-3xl p-6">Chargement…</main></>}>
      <Carte />
    </Suspense>
  );
}
