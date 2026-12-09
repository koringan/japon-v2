"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { supabase, ensureSession, friendlyError, input, button } from "@/lib/supabase";
import { CATEGORIES, STATUSES, label } from "@/lib/activities";
import { mapsSearchUrl } from "@/lib/maps";

declare global {
  interface Window { google?: any; }
}

type Person = { id: string; display_name: string; color: string };
type Activity = { id: string; author_id: string; name: string; city: string | null; place: string | null; category: string; status: string };
type Loc = { activity_id: string; lat: number; lon: number; label: string | null; source: string; status: string };
type Day = { id: string; day_date: string };
type Item = { day_id: string; slot: string; activity_id: string | null };
type TravelMode = "WALKING" | "TRANSIT" | "DRIVING";

const SLOT_ORDER = ["matin", "midi", "apres_midi", "soir"];
let googleMapsPromise: Promise<any> | null = null;

function loadGoogleMaps(apiKey: string): Promise<any> {
  if (window.google?.maps) return Promise.resolve(window.google);
  if (googleMapsPromise) return googleMapsPromise;

  googleMapsPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>('script[data-google-maps="true"]');
    if (existing) {
      existing.addEventListener("load", () => resolve(window.google), { once: true });
      existing.addEventListener("error", () => reject(new Error("Impossible de charger Google Maps.")), { once: true });
      return;
    }
    const script = document.createElement("script");
    script.dataset.googleMaps = "true";
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey)}&v=weekly&loading=async`;
    script.async = true;
    script.defer = true;
    script.onload = () => window.google ? resolve(window.google) : reject(new Error("Google Maps n'a pas pu démarrer."));
    script.onerror = () => reject(new Error("Google Maps n'a pas pu être chargé. Vérifie la clé API et les API activées."));
    document.head.appendChild(script);
  }).catch((error) => {
    googleMapsPromise = null;
    throw error;
  });
  return googleMapsPromise;
}

function Carte() {
  const { id } = useParams<{ id: string }>();
  const mapDiv = useRef<HTMLDivElement>(null);
  const mapRef = useRef<any>(null);
  const markersRef = useRef<any[]>([]);
  const infoRef = useRef<any>(null);
  const directionsRef = useRef<any[]>([]);
  const geocoderRef = useRef<any>(null);
  const [mapReady, setMapReady] = useState(false);
  const [mapError, setMapError] = useState("");
  const [people, setPeople] = useState<Person[]>([]);
  const [acts, setActs] = useState<Activity[]>([]);
  const [locs, setLocs] = useState<Loc[]>([]);
  const [days, setDays] = useState<Day[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  const [f, setF] = useState({ category: "", city: "", author: "", status: "" });
  const [day, setDay] = useState("");
  const [travelMode, setTravelMode] = useState<TravelMode>("TRANSIT");
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const sb = supabase();
    const [p, a, l, v] = await Promise.all([
      sb.from("participants").select("id,display_name,color").eq("trip_id", id),
      sb.from("activities").select("id,author_id,name,city,place,category,status").eq("trip_id", id).order("created_at"),
      sb.from("locations").select("activity_id,lat,lon,label,source,status").eq("trip_id", id),
      sb.from("itinerary_versions").select("id").eq("trip_id", id).order("version_no", { ascending: false }).limit(1).maybeSingle(),
    ]);
    const err = p.error ?? a.error ?? l.error ?? v.error;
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
    ensureSession().then(async () => {
      await load();
      if (cancelled) return;
      ch = sb.channel(`carte-${id}`);
      for (const table of ["activities", "locations", "itinerary_versions"]) {
        ch.on("postgres_changes", { event: "*", schema: "public", table, filter: `trip_id=eq.${id}` }, load);
      }
      ch.subscribe();
    }).catch((e) => setError(friendlyError(e.message)));
    return () => { cancelled = true; if (ch) sb.removeChannel(ch); };
  }, [id, load]);

  useEffect(() => {
    const key = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;
    if (!key) {
      setMapError("La carte Google Maps nécessite NEXT_PUBLIC_GOOGLE_MAPS_API_KEY dans les variables d'environnement Vercel.");
      return;
    }
    let cancelled = false;
    loadGoogleMaps(key).then((google) => {
      if (cancelled || !mapDiv.current) return;
      const map = new google.maps.Map(mapDiv.current, {
        center: { lat: 36.2, lng: 138.2 },
        zoom: 5,
        mapTypeControl: false,
        streetViewControl: false,
        fullscreenControl: true,
        clickableIcons: true,
        gestureHandling: "greedy",
        backgroundColor: "#f7f2e8",
      });
      mapRef.current = map;
      infoRef.current = new google.maps.InfoWindow();
      directionsRef.current = [];
      geocoderRef.current = new google.maps.Geocoder();
      setMapReady(true);
    }).catch((e) => { if (!cancelled) setMapError(e.message); });
    return () => { cancelled = true; };
  }, []);

  const cities = useMemo(() => [...new Set(acts.map((a) => a.city).filter(Boolean))] as string[], [acts]);
  const shown = useMemo(() => acts.filter((a) =>
    (!f.category || a.category === f.category) && (!f.city || a.city === f.city) &&
    (!f.author || a.author_id === f.author) && (!f.status || a.status === f.status)
  ), [acts, f]);
  const locOf = useCallback((aid: string) => locs.find((l) => l.activity_id === aid), [locs]);
  const placed = shown.filter((a) => locOf(a.id));
  const missing = acts.filter((a) => !locOf(a.id));

  async function patch(aid: string, values: Record<string, unknown>) {
    const { error } = await supabase().from("locations").update({ ...values, updated_at: new Date().toISOString() }).eq("activity_id", aid);
    if (error) setError(friendlyError(error.message));
    else await load();
  }

  useEffect(() => {
    const map = mapRef.current;
    const google = window.google;
    if (!mapReady || !map || !google) return;
    markersRef.current.forEach((marker) => marker.setMap(null));
    markersRef.current = [];
    for (const activity of placed) {
      const loc = locOf(activity.id)!;
      const color = people.find((p) => p.id === activity.author_id)?.color ?? "#B91C1C";
      const marker = new google.maps.Marker({
        map,
        position: { lat: Number(loc.lat), lng: Number(loc.lon) },
        title: activity.name,
        draggable: true,
        icon: { path: google.maps.SymbolPath.CIRCLE, scale: 9, fillColor: color, fillOpacity: 1, strokeColor: "#fff", strokeWeight: 2 },
      });
      marker.addListener("click", () => {
        const url = mapsSearchUrl({ name: activity.name, place: activity.place, city: activity.city, manual: { lat: Number(loc.lat), lon: Number(loc.lon) } });
        infoRef.current?.setContent(`<div style="font:14px Arial;max-width:220px"><strong>${activity.name.replace(/[&<>"']/g, "")}</strong><p style="margin:6px 0">${(activity.city ?? "").replace(/[&<>"']/g, "")}</p><a href="${url}" target="_blank" rel="noopener">Ouvrir dans Google Maps ↗</a></div>`);
        infoRef.current?.open({ map, anchor: marker });
      });
      marker.addListener("dragend", () => {
        const position = marker.getPosition();
        if (position) void patch(activity.id, { lat: position.lat(), lon: position.lng(), source: "manual", status: "verified" });
      });
      markersRef.current.push(marker);
    }
    if (!day && placed.length) {
      const bounds = new google.maps.LatLngBounds();
      placed.forEach((a) => { const l = locOf(a.id)!; bounds.extend({ lat: Number(l.lat), lng: Number(l.lon) }); });
      map.fitBounds(bounds, 60);
      if (placed.length === 1) map.setZoom(14);
    }
  }, [mapReady, placed, people, locs, day]);

  useEffect(() => {
    const google = window.google;
    const map = mapRef.current;
    if (!mapReady || !google || !map) return;
    directionsRef.current.forEach((renderer) => renderer.setMap(null));
    directionsRef.current = [];
    if (!day) { setProgress(""); return; }
    const ordered = items.filter((i) => i.day_id === day && i.activity_id)
      .sort((a, b) => SLOT_ORDER.indexOf(a.slot) - SLOT_ORDER.indexOf(b.slot))
      .map((i) => acts.find((a) => a.id === i.activity_id))
      .filter((a): a is Activity => !!a)
      .map((a) => ({ activity: a, loc: locOf(a.id) }))
      .filter((x): x is { activity: Activity; loc: Loc } => !!x.loc);
    if (ordered.length < 2) { setProgress("Il faut au moins deux étapes géolocalisées pour tracer un itinéraire."); return; }

    setProgress("Calcul des trajets entre les étapes…");
    const service = new google.maps.DirectionsService();
    let cancelled = false, completed = 0, totalSeconds = 0, totalMeters = 0, failures = 0;
    const segments = ordered.slice(0, -1).map((from, index) => ({ from, to: ordered[index + 1] }));
    // Google Directions ne gère pas les waypoints en mode transports en commun : calcul par segment.
    segments.forEach(({ from, to }) => {
      service.route({
        origin: { lat: Number(from.loc.lat), lng: Number(from.loc.lon) },
        destination: { lat: Number(to.loc.lat), lng: Number(to.loc.lon) },
        travelMode: google.maps.TravelMode[travelMode],
        ...(travelMode === "TRANSIT" ? { transitOptions: { departureTime: new Date() } } : {}),
      }, (result: any, status: string) => {
        if (cancelled) return;
        completed += 1;
        if (status === "OK" && result) {
          const renderer = new google.maps.DirectionsRenderer({
            map, directions: result, suppressMarkers: true, preserveViewport: true,
            polylineOptions: { strokeColor: "#B91C1C", strokeWeight: 5, strokeOpacity: 0.82 },
          });
          directionsRef.current.push(renderer);
          const leg = result.routes?.[0]?.legs?.[0];
          totalSeconds += leg?.duration?.value ?? 0;
          totalMeters += leg?.distance?.value ?? 0;
        } else failures += 1;
        if (completed === segments.length) {
          const summary = `${(totalMeters / 1000).toFixed(1)} km · environ ${Math.round(totalSeconds / 60)} min`;
          setProgress(failures ? `${summary} · ${failures} segment(s) sans itinéraire, change de mode ou vérifie les lieux.` : `Parcours complet · ${summary}`);
          if (directionsRef.current.length) {
            const bounds = new google.maps.LatLngBounds();
            directionsRef.current.forEach((renderer) => renderer.getDirections()?.routes?.[0]?.overview_path?.forEach((point: any) => bounds.extend(point)));
            if (!bounds.isEmpty()) map.fitBounds(bounds, 60);
          }
        }
      });
    });
    return () => { cancelled = true; };
  }, [mapReady, day, travelMode, items, acts, locs, locOf]);

  async function geocode() {
    const geocoder = geocoderRef.current;
    if (!geocoder || !window.google) {
      setError("La géolocalisation Google nécessite le chargement de la carte et une clé API valide.");
      return;
    }
    setError("");
    const failed: string[] = [];
    for (let n = 0; n < missing.length; n++) {
      const activity = missing[n];
      setProgress(`Recherche du lieu ${n + 1}/${missing.length} : ${activity.name}`);
      const address = [activity.place || activity.name, activity.city, "Japon"].filter(Boolean).join(", ");
      try {
        const result = await geocoder.geocode({ address, componentRestrictions: { country: "JP" } });
        const point = result.results?.[0]?.geometry?.location;
        if (!point) failed.push(activity.name);
        else {
          const { error } = await supabase().from("locations").upsert({
            activity_id: activity.id, trip_id: id, lat: point.lat(), lon: point.lng(),
            label: result.results[0].formatted_address?.slice(0, 300) ?? address,
            opening_hours: null, source: "google_maps", status: "estimated",
          }, { onConflict: "activity_id" });
          if (error) throw error;
        }
      } catch {
        failed.push(activity.name);
      }
      if (n < missing.length - 1) await new Promise((resolve) => setTimeout(resolve, 250));
    }
    setProgress(failed.length ? `Introuvables : ${failed.join(", ")}. Précise le nom ou l'adresse.` : "Tous les lieux ont été localisés.");
    await load();
  }

  const filters: [keyof typeof f, string, readonly (readonly [string, string])[]][] = [
    ["category", "Catégorie", CATEGORIES],
    ["city", "Ville", cities.map((c) => [c, c] as const)],
    ["author", "Participant", people.map((p) => [p.id, p.display_name] as const)],
    ["status", "Statut", STATUSES],
  ];

  return (
    <main className="mx-auto w-full max-w-7xl space-y-5 px-4 py-5 sm:px-6 sm:py-8 lg:px-8 lg:py-10">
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
        <select value={day} onChange={(e) => setDay(e.target.value)} className={input + " sm:w-auto"} aria-label="Parcours du jour">
          <option value="">Tous les lieux · pas de parcours</option>
          {days.map((d) => <option key={d.id} value={d.id}>{new Date(d.day_date + "T00:00:00").toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "short" })}</option>)}
        </select>
        {day && <select value={travelMode} onChange={(e) => setTravelMode(e.target.value as TravelMode)} className={input + " sm:w-auto"} aria-label="Mode de transport">
          <option value="TRANSIT">Transports en commun</option><option value="WALKING">À pied</option><option value="DRIVING">Voiture</option>
        </select>}
        {missing.length > 0 && <button className={button} onClick={geocode} disabled={!mapReady}>Localiser {missing.length} lieu(x)</button>}
        <span className="text-sm">{progress}</span>
      </div>
      {mapError ? (
        <section className="trip-panel space-y-3 p-5">
          <h2 className="font-semibold">Google Maps n'est pas encore configuré</h2>
          <p className="text-sm">{mapError}</p>
          <p className="text-sm">Ajoute la clé Google Maps JavaScript API dans les variables d'environnement Vercel, puis redéploie. Les liens individuels restent disponibles ci-dessous.</p>
          <a className="text-sm underline" href="https://console.cloud.google.com/google/maps-apis/credentials" target="_blank" rel="noopener noreferrer">Ouvrir Google Cloud Console ↗</a>
        </section>
      ) : (
        <div ref={mapDiv} className="h-[58vh] min-h-[380px] w-full overflow-hidden rounded-2xl border border-stone-300 shadow-sm sm:h-[68vh]" aria-label="Carte Google Maps des lieux du voyage" />
      )}
      <p className="text-xs opacity-70">Les repères reprennent la couleur du participant qui a ajouté l'envie. Tu peux les déplacer pour corriger une position. Le parcours est calculé par Google Maps selon le mode de transport choisi ; les durées dépendent des conditions et des horaires disponibles.</p>
      <ul className="grid gap-2 sm:grid-cols-2">
        {placed.map((a) => {
          const l = locOf(a.id)!;
          return (
            <li key={a.id} className="space-y-1 rounded-xl border border-stone-300 bg-white/70 p-3 text-sm">
              <p className="font-medium">{a.name}</p>
              <p className="opacity-70">{l.label || a.place || a.city || "Japon"}</p>
              <div className="flex flex-wrap gap-3">
                <a href={mapsSearchUrl({ name: a.name, place: a.place, city: a.city, manual: { lat: Number(l.lat), lon: Number(l.lon) } })} target="_blank" rel="noopener noreferrer" className="underline">Ouvrir dans Google Maps ↗</a>
                <span className="opacity-70">Position {l.status === "verified" ? "confirmée" : "à vérifier"}</span>
                {l.status !== "verified" && <button className="underline" onClick={() => patch(a.id, { status: "verified" })}>Confirmer</button>}
              </div>
            </li>
          );
        })}
      </ul>
      {missing.length > 0 && <p className="text-sm">Lieux à localiser : {missing.map((a) => a.name).join(", ")}</p>}
      {error && <p role="alert" className="text-red-700">{error}</p>}
    </main>
  );
}

export default function Page() {
  return <Suspense fallback={<main className="mx-auto max-w-3xl p-6">Chargement…</main>}><Carte /></Suspense>;
}
