"use client";
import "maplibre-gl/dist/maplibre-gl.css";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import type { RealtimeChannel } from "@supabase/supabase-js";
import type { Map as MLMap, Marker, GeoJSONSource } from "maplibre-gl";
import { supabase, ensureSession, friendlyError, input, button } from "@/lib/supabase";
import { CATEGORIES, STATUSES, label } from "@/lib/activities";
import { mapsSearchUrl } from "@/lib/maps";

type Person = { id: string; display_name: string; color: string };
type Activity = { id: string; author_id: string; name: string; city: string | null; place: string | null; category: string; status: string };
type Loc = { activity_id: string; lat: number; lon: number; label: string | null; opening_hours: string | null; source: string; status: string };
type Day = { id: string; day_date: string };
type Item = { day_id: string; slot: string; activity_id: string | null };

const SLOT_ORDER = ["matin", "midi", "apres_midi", "soir"];
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function Carte() {
  const { id } = useParams<{ id: string }>();
  const mapDiv = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MLMap | null>(null);
  const markers = useRef<Marker[]>([]);
  const fitted = useRef("");
  const [mapGen, setMapGen] = useState(0);
  const [people, setPeople] = useState<Person[]>([]);
  const [acts, setActs] = useState<Activity[]>([]);
  const [locs, setLocs] = useState<Loc[]>([]);
  const [days, setDays] = useState<Day[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  const [f, setF] = useState({ category: "", city: "", author: "", status: "" });
  const [day, setDay] = useState("");
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const sb = supabase();
    const [p, a, l, v] = await Promise.all([
      sb.from("participants").select("id,display_name,color").eq("trip_id", id),
      sb.from("activities").select("id,author_id,name,city,place,category,status").eq("trip_id", id).order("created_at"),
      sb.from("locations").select("*").eq("trip_id", id),
      sb.from("itinerary_versions").select("id").eq("trip_id", id).order("version_no", { ascending: false }).limit(1).maybeSingle(),
    ]);
    const err = p.error ?? a.error ?? l.error;
    if (err) setError(friendlyError(err.message));
    setPeople(p.data ?? []);
    setActs(a.data ?? []);
    setLocs(l.data ?? []);
    if (v.data) {
      const d = await sb.from("itinerary_days").select("id,day_date").eq("version_id", v.data.id).order("day_date");
      const ids = (d.data ?? []).map((x) => x.id);
      const it = ids.length ? await sb.from("itinerary_items").select("day_id,slot,activity_id").in("day_id", ids).order("position") : { data: [] };
      setDays(d.data ?? []);
      setItems(it.data ?? []);
    } else {
      setDays([]);
      setItems([]);
    }
  }, [id]);

  useEffect(() => {
    const sb = supabase();
    let ch: RealtimeChannel | undefined;
    let cancelled = false;
    ensureSession()
      .then(async () => {
        await load();
        if (cancelled) return;
        ch = sb.channel(`carte-${id}`);
        for (const table of ["activities", "locations", "itinerary_versions"]) {
          ch.on("postgres_changes", { event: "*", schema: "public", table, filter: `trip_id=eq.${id}` }, load);
        }
        ch.subscribe();
      })
      .catch((e) => setError(friendlyError(e.message)));
    return () => {
      cancelled = true;
      if (ch) sb.removeChannel(ch);
    };
  }, [id, load]);

  useEffect(() => {
    let map: MLMap | undefined;
    let gone = false;
    import("maplibre-gl").then((ml) => {
      if (gone || !mapDiv.current) return;
      map = new ml.Map({
        container: mapDiv.current, center: [138, 36], zoom: 4.5,
        style: {
          version: 8,
          sources: { osm: { type: "raster", tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"], tileSize: 256, maxzoom: 19, attribution: "© OpenStreetMap contributors" } },
          layers: [{ id: "osm", type: "raster", source: "osm" }],
        },
      });
      const m = map;
      m.on("load", () => {
        m.addSource("route", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
        m.addLayer({ id: "route", type: "line", source: "route", paint: { "line-color": "#B91C1C", "line-width": 3 } });
        mapRef.current = m;
        setMapGen((g) => g + 1);
      });
    });
    return () => {
      gone = true;
      map?.remove();
      mapRef.current = null;
    };
  }, []);

  const cities = [...new Set(acts.map((a) => a.city).filter(Boolean))] as string[];
  const shown = acts.filter((a) => (!f.category || a.category === f.category) && (!f.city || a.city === f.city) &&
    (!f.author || a.author_id === f.author) && (!f.status || a.status === f.status));
  const locOf = (aid: string) => locs.find((l) => l.activity_id === aid);
  const placed = shown.filter((a) => locOf(a.id));
  const missing = acts.filter((a) => !locOf(a.id));

  async function patch(aid: string, values: Record<string, unknown>) {
    const { error } = await supabase().from("locations").update({ ...values, updated_at: new Date().toISOString() }).eq("activity_id", aid);
    if (error) setError(friendlyError(error.message));
    else load();
  }

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    let gone = false;
    import("maplibre-gl").then((ml) => {
      if (gone) return;
      markers.current.forEach((m) => m.remove());
      markers.current = [];
      const bounds = new ml.LngLatBounds();
      for (const a of placed) {
        const l = locOf(a.id)!;
        const m = new ml.Marker({ color: people.find((p) => p.id === a.author_id)?.color ?? "#555555", draggable: true })
          .setLngLat([l.lon, l.lat])
          .setPopup(new ml.Popup({ offset: 25 }).setText(`${a.name} · ${label(CATEGORIES, a.category)} · position ${l.status === "verified" ? "vérifiée" : "estimée"}`))
          .addTo(map);
        m.on("dragend", () => patch(a.id, { lat: m.getLngLat().lat, lon: m.getLngLat().lng, source: "manual", status: "verified" }));
        markers.current.push(m);
        bounds.extend([l.lon, l.lat]);
      }
      const key = placed.map((a) => a.id).join();
      if (!bounds.isEmpty() && fitted.current !== key) {
        fitted.current = key;
        map.fitBounds(bounds, { padding: 60, maxZoom: 13, duration: 0 });
      }
    });
    return () => { gone = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapGen, locs, people, acts, f]);

  useEffect(() => {
    const map = mapRef.current;
    const src = map?.getSource("route") as GeoJSONSource | undefined;
    if (!map || !src) return;
    const pts = items.filter((i) => i.day_id === day && i.activity_id)
      .sort((a, b) => SLOT_ORDER.indexOf(a.slot) - SLOT_ORDER.indexOf(b.slot))
      .map((i) => locs.find((l) => l.activity_id === i.activity_id))
      .filter((l): l is Loc => !!l);
    if (pts.length < 2) {
      src.setData({ type: "FeatureCollection", features: [] });
      return;
    }
    src.setData({ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: pts.map((l) => [l.lon, l.lat]) } });
    const lons = pts.map((l) => l.lon), lats = pts.map((l) => l.lat);
    map.fitBounds([[Math.min(...lons), Math.min(...lats)], [Math.max(...lons), Math.max(...lats)]], { padding: 60, maxZoom: 14 });
  }, [day, items, locs, mapGen]);

  // Nominatim : 1 requête par seconde au maximum, depuis le navigateur (en-tête Referer), résultats conservés en base.
  async function geocode() {
    setError("");
    const failed: string[] = [];
    for (let n = 0; n < missing.length; n++) {
      const a = missing[n];
      setProgress(`Géolocalisation ${n + 1}/${missing.length} : ${a.name}`);
      const q = [a.place || a.name, a.city].filter(Boolean).join(", ");
      try {
        const res = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=jp&extratags=1&accept-language=fr&q=${encodeURIComponent(q)}`);
        const r = res.ok ? (await res.json())[0] : null;
        if (!r) failed.push(a.name);
        else {
          const { error } = await supabase().from("locations").upsert({
            activity_id: a.id, trip_id: id, lat: Number(r.lat), lon: Number(r.lon), label: String(r.display_name).slice(0, 300),
            opening_hours: r.extratags?.opening_hours ? String(r.extratags.opening_hours).slice(0, 300) : null,
            source: "nominatim", status: "estimated",
          }, { onConflict: "activity_id" });
          if (error) throw error;
        }
      } catch {
        failed.push(a.name);
      }
      if (n < missing.length - 1) await sleep(1100);
    }
    setProgress(failed.length ? `Introuvables : ${failed.join(", ")}. Précise le lieu ou l'adresse dans l'envie.` : "Géolocalisation terminée.");
    load();
  }

  const filters: [keyof typeof f, string, readonly (readonly [string, string])[]][] = [
    ["category", "Catégorie", CATEGORIES],
    ["city", "Ville", cities.map((c) => [c, c] as const)],
    ["author", "Participant", people.map((p) => [p.id, p.display_name] as const)],
    ["status", "Statut", STATUSES],
  ];

  return (
    <main className="scrapbook-page scrapbook-map mx-auto w-full max-w-7xl space-y-5 px-4 py-5 sm:px-6 sm:py-8 lg:px-8 lg:py-10">
      <Link href={`/trip/${id}`} className="text-sm underline">Retour au voyage</Link>
      <div className="flex items-center justify-between gap-3"><div><p className="hand mb-1 text-lg text-red-800">場所 · Les lieux du voyage</p><h1 className="trip-page-title">Carte</h1></div><span aria-hidden className="hidden text-4xl text-red-800/30 sm:block">鳥居</span></div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {filters.map(([k, name, opts]) => (
          <select key={k} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} className={input} aria-label={name}>
            <option value="">{name} : toutes</option>
            {opts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <select value={day} onChange={(e) => setDay(e.target.value)} className={input + " sm:w-auto"} aria-label="Trajet du jour">
          <option value="">Trajet du jour : aucun</option>
          {days.map((d) => (
            <option key={d.id} value={d.id}>
              {new Date(d.day_date + "T00:00:00").toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "short" })}
            </option>
          ))}
        </select>
        {missing.length > 0 && <button className={button} onClick={geocode}>Géolocaliser {missing.length} envie(s)</button>}
        <span className="text-sm">{progress}</span>
      </div>
      <div ref={mapDiv} className="h-[55vh] min-h-[360px] w-full overflow-hidden rounded-2xl border border-stone-300 shadow-sm sm:h-[65vh]" />
      <p className="text-xs opacity-70">
        Les repères ont la couleur de leur auteur ; glisse un repère pour corriger sa position. La ligne d&apos;un jour relie les étapes dans l&apos;ordre,
        en ligne droite : ce n&apos;est pas un itinéraire. Données © OpenStreetMap contributors.
      </p>
      <ul className="space-y-2">
        {placed.map((a) => {
          const l = locOf(a.id)!;
          return (
            <li key={a.id} className="space-y-1 rounded border border-stone-300 p-3 text-sm">
              <p className="font-medium">{a.name}</p>
              {l.label && <p className="opacity-70">{l.label}</p>}
              <p>
                <a href={mapsSearchUrl({ name: a.name, place: a.place, city: a.city, manual: l.source === "manual" ? { lat: l.lat, lon: l.lon } : undefined })}
                  target="_blank" rel="noopener noreferrer" className="underline">Ouvrir dans Google Maps</a>
              </p>
              <p>
                Position {l.status === "verified" ? "vérifiée" : "estimée (à confirmer)"}
                {l.status !== "verified" && <button className="ml-2 underline" onClick={() => patch(a.id, { status: "verified" })}>Confirmer</button>}
              </p>
              {l.opening_hours && <p>Horaires (OpenStreetMap, non vérifiés) : {l.opening_hours}</p>}
            </li>
          );
        })}
      </ul>
      {missing.length > 0 && <p className="text-sm">Position non disponible : {missing.map((a) => a.name).join(", ")}</p>}
      {error && <p role="alert" className="text-red-700">{error}</p>}
    </main>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<main className="mx-auto max-w-3xl p-6">Chargement…</main>}>
      <Carte />
    </Suspense>
  );
}
