"use client";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams, useSearchParams } from "next/navigation";
import Link from "next/link";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { CalendarPlus, ChevronLeft, ChevronRight, Footprints, LocateFixed, LocateOff, Pause, Play, Route, SlidersHorizontal, Train, X } from "lucide-react";
import { supabase, ensureSession, friendlyError, input, button } from "@/lib/supabase";
import { apiPost } from "@/lib/api";
import { CATEGORIES, PRIORITY_WEIGHT, STATUSES } from "@/lib/activities";
import { cityColors } from "@/lib/cityColors";
import { mapsSearchUrl, mapsTransitUrl, placeQuery, type Place } from "@/lib/maps";
import { arc, betterOrder, distanceLabel, forgottenNear, meters, midpoint, pathMeters, type Point } from "@/lib/mapPlan";
import { readLegs, saveLegs, type Leg } from "@/lib/legStore";
import { geocodeActivity, sleep } from "@/lib/geocode";
import { editLatestItinerary, type EditItem } from "@/lib/itinerary";
import { nearbySearch } from "@/lib/placePhotos";
import type { NearbyKind, NearbyReply } from "@/lib/nearby";
import { inOrder, isoToday } from "@/lib/today";
import ErrorToast from "@/components/ErrorToast";
import PageHero from "@/components/PageHero";
import TripMap from "@/components/maps/TripMap";
import DayPicker from "@/components/maps/DayPicker";
import { PoiCard, WishCard } from "@/components/maps/PlaceCard";
import type { MapLine, MapMarker, TripMapProps } from "@/components/maps/types";
import PageFooterArt from "@/components/PageFooterArt";
import { cacheGet, useCacheSnapshot } from "@/lib/pageCache";
import { fetchLatestVersionContent } from "@/lib/versionContent";

type Person = { id: string; display_name: string; color: string };
type Activity = {
  id: string; author_id: string; name: string; description: string | null; city: string | null; place: string | null;
  category: string; status: string; duration_min: number | null; budget_eur: number | null;
};
type Loc = { activity_id: string; lat: number; lon: number; label: string | null; opening_hours: string | null; source: string; status: string };
type Vote = { activity_id: string; participant_id: string; priority: string };
type Day = { id: string; day_date: string; city: string | null };
type Item = { id: string; day_id: string; slot: string; activity_id: string | null; title: string };
type Snapshot = { people: Person[]; acts: Activity[]; locs: Loc[]; votes: Vote[]; days: Day[]; items: Item[] };
type Around = { anchor: string; kind: NearbyKind; reply?: NearbyReply; error?: string };

const OFF_COLOR = "#77708a"; // envie pas encore au programme
const SLOT_TEXT: Record<string, string> = { matin: "matin", midi: "midi", apres_midi: "après-midi", soir: "soirée" };
const POI_CATEGORY: Record<NearbyKind, string> = { restaurant: "gastronomie", cafe: "gastronomie", sight: "culture", bar: "nocturne" };
const AROUND_M = 800;
const FOOT_M = 3000; // au-delà, le serveur ne calcule pas de trajet à pied
const EXT = { target: "_blank", rel: "noopener noreferrer" } as const;
const shortDate = (iso: string) => new Date(iso + "T00:00:00").toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "short" });
const plural = (n: number, word: string) => `${n} ${word}${n > 1 ? "s" : ""}`;

function Carte() {
  const { id } = useParams<{ id: string }>();
  // Données déjà vues pendant la session : affichées tout de suite, puis rafraîchies par load().
  const [seen] = useState(() => cacheGet<Snapshot>(`carte:${id}`));
  const [loaded, setLoaded] = useState(Boolean(seen));
  const [people, setPeople] = useState<Person[]>(seen?.people ?? []);
  const [acts, setActs] = useState<Activity[]>(seen?.acts ?? []);
  const [locs, setLocs] = useState<Loc[]>(seen?.locs ?? []);
  const [votes, setVotes] = useState<Vote[]>(seen?.votes ?? []);
  const [days, setDays] = useState<Day[]>(seen?.days ?? []);
  const [items, setItems] = useState<Item[]>(seen?.items ?? []);
  const [f, setF] = useState({ category: "", city: "", author: "", status: "", planned: "" });
  const [filtering, setFiltering] = useState(false);
  const [fixing, setFixing] = useState(false);
  const [selected, setSelected] = useState("");
  const [focus, setFocus] = useState<TripMapProps["view"] | null>(null);
  const [legs, setLegs] = useState<Record<string, Leg>>(() => (typeof window === "undefined" ? {} : readLegs()));
  const [around, setAround] = useState<Around | null>(null);
  const [me, setMe] = useState<Point | null>(null);
  // Visite guidée de la journée : étape montrée, lecture automatique ou non.
  const [tour, setTour] = useState<{ n: number; playing: boolean } | null>(null);
  const [tracking, setTracking] = useState(false);
  const [progress, setProgress] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState("");
  const [loadError, setLoadError] = useState("");
  const [today] = useState(() => isoToday(new Date()));
  const stage = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    const sb = supabase();
    // Tout part en même temps, programme compris (jours et créneaux imbriqués dans une seule requête).
    const [p, a, l, v, c] = await Promise.all([
      sb.from("participants").select("id,display_name,color").eq("trip_id", id),
      sb.from("activities").select("id,author_id,name,description,city,place,category,status,duration_min,budget_eur").eq("trip_id", id).order("created_at"),
      sb.from("locations").select("*").eq("trip_id", id),
      sb.from("votes").select("activity_id,participant_id,priority").eq("trip_id", id),
      fetchLatestVersionContent<Day, Item>(sb, id, "id,day_date,city", "id,day_id,slot,activity_id,title"),
    ]);
    const err = p.error ?? a.error ?? l.error ?? v.error ?? c.error;
    // Une coupure passagère ne doit pas vider la carte : on garde ce qui est affiché.
    if (err) return setLoadError(friendlyError(err.message));
    setLoadError("");
    setPeople(p.data ?? []);
    setActs(a.data ?? []);
    setLocs(l.data ?? []);
    setVotes(v.data ?? []);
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
        for (const table of ["activities", "locations", "votes", "itinerary_versions"]) {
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

  useCacheSnapshot(`carte:${id}`, { people, acts, locs, votes, days, items } satisfies Snapshot, loaded);

  // Journée montrée : celle choisie, sinon celle du lien (?jour=AAAA-MM-JJ), sinon aujourd'hui pendant le voyage, sinon tout.
  // La date (et non l'identifiant du jour) survit à l'enregistrement d'une nouvelle version du programme.
  const jour = useSearchParams().get("jour") ?? "";
  const [picked, setPicked] = useState<{ jour: string; date: string } | null>(null);
  const date = picked?.jour === jour ? picked.date : jour || today;
  const day = days.find((d) => d.day_date === date);

  const colorOf = cityColors(days.map((d) => d.city));
  const actById = useMemo(() => new Map(acts.map((a) => [a.id, a] as const)), [acts]);
  const locById = useMemo(() => new Map(locs.map((l) => [l.activity_id, l] as const)), [locs]);
  const placeOf = (a: Activity): Place => {
    const l = locById.get(a.id);
    return { name: a.name, place: a.place, city: a.city, manual: l?.source === "manual" ? { lat: l.lat, lon: l.lon } : undefined };
  };
  const itemsOf = (d: Day) => inOrder(items.filter((i) => i.day_id === d.id));
  const plannedIn = new Map<string, { day: Day; n: number; slot: string }[]>();
  days.forEach((d, n) => itemsOf(d).forEach((i) => {
    if (i.activity_id) plannedIn.set(i.activity_id, [...(plannedIn.get(i.activity_id) ?? []), { day: d, n: n + 1, slot: i.slot }]);
  }));
  const pointsOf = (d: Day) => itemsOf(d).flatMap((i) => (i.activity_id && locById.get(i.activity_id)) || []);

  // --- Journée choisie : étapes, trajets, meilleur ordre
  const steps = day ? itemsOf(day) : [];
  const stops = steps.flatMap((i) => (i.activity_id ? [i.activity_id] : []));
  const stepOf = (aid: string) => stops.flatMap((x, n) => (x === aid ? [n + 1] : [])).join("·") || undefined;
  // Repas, soirées et temps libre gardent leur moment : on ne propose pas de dîner le matin.
  const better = day ? betterOrder(steps.map((i) => {
    const a = i.activity_id ? actById.get(i.activity_id) : undefined;
    return { at: a && locById.get(a.id), fixed: !a || i.slot === "soir" || a.category === "gastronomie" || a.category === "nocturne" };
  })) : null;

  // Étapes localisées qui se suivent.
  const pairsIn = (d: Day) => {
    const ids = itemsOf(d).flatMap((i) => (i.activity_id && locById.has(i.activity_id) ? [i.activity_id] : []));
    return ids.slice(1).map((to, n) => ({ from: ids[n], to })).filter((p) => p.from !== p.to);
  };
  const pairs = day ? pairsIn(day) : [];
  // Les coordonnées font partie de la clé : corriger une position recalcule ses trajets.
  const legKey = (from: string, to: string) => [from, to].map((x) => { const l = locById.get(x); return `${x}@${l?.lat},${l?.lon}`; }).join(">");
  const pairsSig = JSON.stringify(pairs.map((p) => ({ ...p, key: legKey(p.from, p.to) })));
  const legsRef = useRef(legs);
  useEffect(() => { legsRef.current = legs; });
  useEffect(() => {
    let active = true;
    let todo = (JSON.parse(pairsSig) as { from: string; to: string; key: string }[]).filter((p) => !legsRef.current[p.key]);
    (async () => {
      for (let round = 0; round < 4 && todo.length > 0 && active; round++) {
        const out = await apiPost<{ legs: Leg[]; remaining: number }>(id, "travel", { shapes: true, pairs: todo.map(({ from, to }) => ({ from, to })) });
        if (!active) return;
        const got = new Map(out.legs.map((l) => [`${l.from}>${l.to}`, l] as const));
        const fresh = Object.fromEntries(todo.flatMap((p) => { const l = got.get(`${p.from}>${p.to}`); return l ? [[p.key, l]] : []; }));
        setLegs((cur) => ({ ...cur, ...fresh }));
        saveLegs(fresh);
        if (!out.remaining || out.legs.length === 0) return;
        todo = todo.filter((p) => !fresh[p.key]);
      }
    })().catch(() => { /* sans temps de marche, la distance à vol d'oiseau reste affichée */ });
    return () => { active = false; };
  }, [pairsSig, id]);

  // --- Envies oubliées, près d'une étape de la journée (ou de tout le voyage)
  const score = (aid: string) => votes.reduce((s, v) => (v.activity_id === aid ? s + (PRIORITY_WEIGHT[v.priority] ?? 0) : s), 0);
  const unplanned = days.length ? acts.filter((a) => !plannedIn.has(a.id)) : [];
  const near = forgottenNear(
    unplanned.filter((a) => score(a.id) >= 0), // un refus du groupe n'est pas un oubli
    (day ? [day] : days).flatMap((d) => itemsOf(d).flatMap((i) => {
      const at = i.activity_id ? locById.get(i.activity_id) : undefined;
      return at ? [{ ref: { day: d, item: i }, at }] : [];
    })),
    (x) => locById.get(x),
  );

  // --- Repères
  const active = Object.values(f).filter(Boolean).length;
  const shown = acts.filter((a) => a.id === selected || stops.includes(a.id) || ((!f.category || a.category === f.category) && (!f.city || a.city === f.city) &&
    (!f.author || a.author_id === f.author) && (!f.status || a.status === f.status) && (!f.planned || plannedIn.has(a.id) === (f.planned === "yes"))));
  const located = shown.filter((a) => locById.has(a.id));
  const missing = acts.filter((a) => !locById.has(a.id));
  // Trajets : vrai chemin à pied quand il est connu, sinon trait droit (proche) ou courbe pointillée (loin, donc en transports).
  const pathBetween = (from: string, to: string): Pick<MapLine, "kind" | "points"> => {
    const a = locById.get(from)!, b = locById.get(to)!, leg = legs[legKey(from, to)];
    if (leg?.path && leg.path.length > 1) return { kind: "walk", points: [a, ...leg.path.map(([lon, lat]) => ({ lat, lon })), b].map((x) => ({ lat: x.lat, lon: x.lon })) };
    return leg?.minutes != null || meters(a, b) <= FOOT_M ? { kind: "walk", points: [a, b].map((x) => ({ lat: x.lat, lon: x.lon })) } : { kind: "far", points: arc(a, b) };
  };
  const pois = around?.reply?.places ?? [];
  const markers: MapMarker[] = [
    ...located.map((a) => {
      const l = locById.get(a.id)!, where = plannedIn.get(a.id)?.[0];
      return {
        id: a.id, lat: l.lat, lon: l.lon, label: a.name, category: a.category, step: stepOf(a.id), selected: selected === a.id,
        color: day && stops.includes(a.id) ? colorOf(day.city).fg : where ? colorOf(where.day.city).fg : OFF_COLOR,
        faded: Boolean(day) && !stops.includes(a.id) && !near.some((x) => x.wish.id === a.id),
      };
    }),
    ...pois.map((p) => ({ id: `poi:${p.id}`, lat: p.lat, lon: p.lon, label: p.name, category: POI_CATEGORY[around!.kind], color: "", poi: true, selected: selected === `poi:${p.id}` })),
  ];
  const lines: MapLine[] = (day ? [day] : days).flatMap((d) => pairsIn(d).map((p, n) => {
    const lineId = `trajet:${d.day_date}:${n}`;
    return { id: lineId, color: colorOf(d.city).fg, active: selected === lineId, ...pathBetween(p.from, p.to) };
  }));
  if (day) {
    // La durée est écrite au milieu de chaque trajet.
    pairsIn(day).forEach((p, n) => {
      const line = lines[n], leg = legs[legKey(p.from, p.to)], a = locById.get(p.from)!, b = locById.get(p.to)!;
      markers.push({
        ...midpoint(line.points), id: `etiquette:${line.id}`, color: line.color, category: "", leg: line.kind === "walk" ? "walk" : "far", selected: line.active,
        label: leg?.minutes != null ? `${leg.minutes} min` : distanceLabel(meters(a, b)),
      });
    });
  } else {
    // Vue du voyage : passage d'une journée à la suivante quand elles sont éloignées.
    days.slice(1).forEach((d, n) => {
      const a = pointsOf(days[n]).at(-1), b = pointsOf(d)[0];
      if (a && b && meters(a, b) > 20_000) lines.push({ id: `ville:${d.day_date}`, kind: "hop", color: OFF_COLOR, points: arc(a, b, 0.1) });
    });
  }
  const basePoints = day && pointsOf(day).length ? pointsOf(day) : located.map((a) => locById.get(a.id)!);
  const base = { key: `jour:${day?.day_date ?? ""}:${day ? stops.join() : located.length}`, points: basePoints.map((l) => ({ lat: l.lat, lon: l.lon })) };

  // --- Actions
  function pickDay(dayId: string) {
    setPicked({ jour, date: days.find((d) => d.id === dayId)?.day_date ?? "" });
    setSelected(""); setAround(null); setFocus(null); setNote(""); setTour(null);
  }
  function select(raw: string) {
    const key = raw.replace(/^etiquette:/, "");
    setTour(null);
    if (key.startsWith("trajet:")) {
      const line = lines.find((l) => l.id === key);
      // En vue d'ensemble, toucher un trajet ouvre sa journée.
      if (!day) return pickDay(days.find((d) => key.startsWith(`trajet:${d.day_date}:`))?.id ?? "");
      setSelected(key); setAround(null);
      if (line) setFocus({ key: `${key}:${line.points.length}`, points: line.points });
      return;
    }
    setSelected(key);
    if (!key.startsWith("poi:") && around && around.anchor !== key) setAround(null);
  }
  // Depuis une liste : la carte va au lieu et revient à l'écran (sur téléphone, la liste est plus bas).
  function goTo(aid: string) {
    const l = locById.get(aid);
    select(aid);
    if (l) setFocus((cur) => ({ key: `lieu:${aid}:${cur?.key.length ?? 0}`, points: [{ lat: l.lat, lon: l.lon }], lift: true }));
    stage.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  // Visite guidée : la carte vole d'une étape à la suivante.
  const visited = stops.filter((x, n) => locById.has(x) && x !== stops[n - 1]);
  const visit = useCallback((n: number, playing: boolean, list: string[], at: (x: string) => Loc | undefined) => {
    const l = at(list[n]);
    if (!l) return setTour(null);
    setTour({ n, playing });
    setSelected(list[n]);
    setAround(null);
    setFocus({ key: `visite:${list[n]}:${n}`, points: [{ lat: l.lat, lon: l.lon }], close: true });
  }, []);
  const visitedSig = visited.join();
  useEffect(() => {
    if (!tour?.playing) return;
    const list = visitedSig.split(",");
    const timer = setTimeout(() => {
      if (tour.n + 1 < list.length) visit(tour.n + 1, true, list, (x) => locById.get(x));
      else setTour({ n: tour.n, playing: false });
    }, 4500);
    return () => clearTimeout(timer);
  }, [tour, visitedSig, locById, visit]);
  const go = (n: number, playing: boolean) => visit(n, playing, visited, (x) => locById.get(x));

  async function patch(aid: string, values: Record<string, unknown>) {
    const { error } = await supabase().from("locations").update({ ...values, updated_at: new Date().toISOString() }).eq("activity_id", aid);
    if (error) setError(friendlyError(error.message));
    load();
  }

  async function save(done: string, change: Parameters<typeof editLatestItinerary>[1]) {
    if (busy) return;
    setBusy(true); setError(""); setNote("");
    try {
      await editLatestItinerary(id, change);
      await load();
      setNote(done);
    } catch (e) {
      setError(friendlyError((e as Error).message));
      load();
    }
    setBusy(false);
  }

  // Ajoute une envie à une journée, juste après l'étape voisine quand on la connaît.
  function addToDay(a: Activity, target: Day, after?: Item) {
    return save(`« ${a.name} » ajouté au ${shortDate(target.day_date)}.`, (all) => {
      const d = all.find((x) => x.date === target.day_date);
      if (!d || all.some((x) => x.items.some((i) => i.activity_id === a.id))) return null;
      const at = after ? d.items.findIndex((i) => i.activity_id === after.activity_id && i.slot === after.slot) : -1;
      const item: EditItem = {
        key: a.id, activity_id: a.id, title: a.name, duration_min: a.duration_min, duration_source: a.duration_min ? "user" : "estimated",
        slot: at >= 0 ? d.items[at].slot : a.category === "nocturne" ? "soir" : a.category === "gastronomie" ? "midi" : "apres_midi",
        budget_eur: a.budget_eur, notes: null,
      };
      d.items.splice(at >= 0 ? at + 1 : d.items.length, 0, item);
      return all;
    });
  }

  function reorder() {
    if (!day || !better) return;
    const before = steps.map((i) => `${i.slot}|${i.activity_id ?? i.title}`).join();
    const order = better.order;
    return save(`Journée réorganisée : environ ${distanceLabel(better.before - better.after)} de moins à vol d'oiseau.`, (all) => {
      const d = all.find((x) => x.date === day.day_date);
      const cur = d ? inOrder(d.items) : [];
      if (!d || cur.map((i) => `${i.slot}|${i.activity_id ?? i.title}`).join() !== before) return null;
      // Les créneaux restent en place, ce sont les étapes qui changent de créneau.
      d.items = order.map((from, n) => ({ ...cur[from], slot: cur[n].slot }));
      return all;
    });
  }

  async function lookAround(anchor: Activity, kind: NearbyKind) {
    if (around?.anchor === anchor.id && around.kind === kind) return setAround(null);
    setAround({ anchor: anchor.id, kind });
    // Une réponse tardive ne remplace pas une recherche plus récente.
    const put = (r: Partial<Around>) => setAround((cur) => (cur?.anchor === anchor.id && cur.kind === kind ? { ...cur, ...r } : cur));
    try {
      const reply = await nearbySearch(id, { activityId: anchor.id, radius: AROUND_M, kind });
      put({ reply });
      const l = locById.get(anchor.id);
      if (l && reply.places.length) setFocus({ key: `autour:${anchor.id}:${kind}`, points: [{ lat: l.lat, lon: l.lon }, ...reply.places.map((p) => ({ lat: p.lat, lon: p.lon }))], lift: true });
    } catch (e) {
      put({ error: friendlyError((e as Error).message) });
    }
  }

  async function poiToWish() {
    const p = pois.find((x) => `poi:${x.id}` === selected), anchor = around && actById.get(around.anchor);
    if (!p || !anchor || busy) return;
    setBusy(true); setError(""); setNote("");
    const { data, error } = await supabase().rpc("add_activity", {
      p_trip_id: id, p_name: p.name.slice(0, 120), p_description: p.type, p_city: anchor.city, p_place: p.altName, p_category: POI_CATEGORY[around.kind],
      p_duration_min: null, p_budget_eur: null, p_url: p.website, p_priority: "high",
    });
    if (error) setError(friendlyError(error.message));
    else {
      // Position connue d'OpenStreetMap : on l'enregistre. Celles de Google ne peuvent pas être conservées (conditions d'utilisation).
      if (around.reply?.source === "osm") {
        await supabase().from("locations").upsert({
          activity_id: data, trip_id: id, lat: p.lat, lon: p.lon, label: p.name.slice(0, 300), opening_hours: null, source: "nominatim", status: "estimated",
        }, { onConflict: "activity_id" });
      }
      await load();
      setAround(null);
      setSelected(data as string);
      setNote(`« ${p.name} » ajouté à vos envies.`);
    }
    setBusy(false);
  }

  // Nominatim : 1 requête par seconde au maximum, depuis le navigateur (en-tête Referer), résultats conservés en base (lib/geocode.ts).
  async function geocode() {
    if (locating) return; // un second clic doublerait les requêtes vers Nominatim (limite : 1 par seconde)
    setLocating(true);
    setError("");
    const failed: string[] = [];
    for (let n = 0; n < missing.length; n++) {
      const a = missing[n];
      setProgress(`Recherche ${n + 1} sur ${missing.length} : ${a.name}`);
      const q = [a.place || a.name, a.city].filter(Boolean).join(", ");
      try {
        if (!(await geocodeActivity(id, a.id, q))) failed.push(a.name);
      } catch {
        failed.push(a.name);
      }
      if (n < missing.length - 1) await sleep(1100);
    }
    setProgress(failed.length ? `Introuvables : ${failed.join(", ")}. Précise le lieu ou l'adresse dans l'envie.` : "Toutes les envies ont une position.");
    setLocating(false);
    load();
  }

  // --- « Autour de moi » : la position reste sur l'appareil, elle n'est ni enregistrée ni partagée.
  useEffect(() => {
    if (!tracking) return;
    if (!navigator.geolocation) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- appareil sans localisation : on referme tout de suite
      setTracking(false);
      setError("Cet appareil ne donne pas sa position.");
      return;
    }
    const watch = navigator.geolocation.watchPosition(
      (p) => setMe({ lat: p.coords.latitude, lon: p.coords.longitude }),
      (e) => {
        if (e.code === e.TIMEOUT) return; // on continue d'attendre
        setTracking(false);
        setMe(null);
        setError(e.code === e.PERMISSION_DENIED ? "Position refusée : autorise la localisation pour ce site dans ton navigateur." : "Position introuvable pour l'instant. Réessaie à l'extérieur.");
      },
      { enableHighAccuracy: true, maximumAge: 20_000, timeout: 20_000 },
    );
    return () => navigator.geolocation.clearWatch(watch);
  }, [tracking]);
  const closest = me ? acts.flatMap((a) => { const l = locById.get(a.id); return l ? [{ a, m: meters(me, l) }] : []; }).sort((x, y) => x.m - y.m).slice(0, 5) : [];
  const farAway = closest.length > 0 && closest[0].m > 100_000;
  // Cadrage sur la première position reçue, puis la carte ne bouge plus toute seule.
  const mine = me && !farAway && !focus ? { key: "moi", points: [me, ...closest.filter((c) => c.m < 5000).slice(0, 3).map((c) => locById.get(c.a.id)!)].map((p) => ({ lat: p.lat, lon: p.lon })) } : null;

  // --- Affichage
  const wish = actById.get(selected);
  const poi = pois.find((p) => `poi:${p.id}` === selected);
  const anchor = around ? actById.get(around.anchor) : undefined;
  const nearSelected = near.find((x) => x.wish.id === selected);
  const nearbyState = !around || around.anchor !== selected ? "" : around.error ? around.error : !around.reply ? "Recherche en cours…"
    : around.reply.places.length ? `${plural(around.reply.places.length, "lieu").replace("lieus", "lieux")} à moins de ${AROUND_M} m.` : "Rien de référencé autour.";
  const dayOptions = days.map((d, n) => ({ id: d.id, text: `Jour ${n + 1} · ${shortDate(d.day_date)}${d.city ? ` · ${d.city}` : ""}` }));
  const total = day ? pathMeters(pointsOf(day)) : 0;
  const filters: [keyof typeof f, string, readonly (readonly [string, string])[]][] = [
    ["planned", "Programme", [["yes", "Au programme"], ["no", "Pas encore au programme"]]],
    ["category", "Catégorie", CATEGORIES],
    ["city", "Ville", [...new Set(acts.map((a) => a.city).filter(Boolean) as string[])].map((c) => [c, c] as const)],
    ["author", "Proposée par", people.map((p) => [p.id, p.display_name] as const)],
    ["status", "Statut", STATUSES],
  ];
  const nearList = near.length > 0 && (
    <section className="map-block">
      <h3>Pas au programme, mais tout près</h3>
      <ul className="map-near">
        {near.slice(0, day ? 4 : 6).map(({ wish: w, near: s, m }) => (
          <li key={w.id}>
            <p><button type="button" className="map-link" onClick={() => goTo(w.id)}>{w.name}</button> est à {distanceLabel(m)} de {s.item.title}{!day && ` (${shortDate(s.day.day_date)})`}.</p>
            <button type="button" className="map-btn" disabled={busy} aria-label={`Ajouter ${w.name} au ${shortDate(s.day.day_date)}`} onClick={() => addToDay(w, s.day, s.item)}><CalendarPlus size={16} />Ajouter</button>
          </li>
        ))}
      </ul>
    </section>
  );

  return (
    <>
    <PageHero title="Carte" subtitle={!loaded ? undefined : day ? `${shortDate(day.day_date)}${day.city ? ` · ${day.city}` : ""}` : `${located.length} lieu${located.length > 1 ? "x" : ""} sur la carte`} />
    <main className="scrapbook-page map-page mx-auto w-full max-w-[1480px] space-y-4 px-4 py-6 sm:px-6 lg:px-8">
      <Link href={`/trip/${id}`} className="mk-back">← Retour au voyage</Link>
      {days.length > 0 && <DayPicker days={days} value={day?.id ?? ""} today={today} colorOf={colorOf} onPick={pickDay} />}
      <div className="map-tools">
        <button type="button" className="map-btn" aria-pressed={tracking} onClick={() => { setTracking(!tracking); setMe(null); setFocus(null); setSelected(""); }}>
          {tracking ? <LocateOff size={16} /> : <LocateFixed size={16} />}{tracking ? "Arrêter" : "Autour de moi"}
        </button>
        <button type="button" className="map-btn" aria-expanded={filtering} onClick={() => setFiltering(!filtering)}><SlidersHorizontal size={16} />Filtrer{active > 0 && ` (${active})`}</button>
        {note && <p role="status">{note} <Link href={`/trip/${id}/programme`} className="underline">Voir le programme</Link></p>}
      </div>
      {filtering && (
        <div className="map-filters">
          {filters.map(([k, name, opts]) => (
            <label key={k}>{name}
              <select value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} className={input}>
                <option value="">Tout</option>
                {opts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </label>
          ))}
          {active > 0 && <button type="button" className="map-btn" onClick={() => setF({ category: "", city: "", author: "", status: "", planned: "" })}>Tout afficher</button>}
        </div>
      )}
      {fixing && <p className="map-fixing">Correction en cours : glisse un repère à sa vraie place. <button type="button" className="underline" onClick={() => setFixing(false)}>Terminer</button></p>}

      <div className="map-layout">
        <div ref={stage} className="map-stage">
          <TripMap markers={markers} lines={lines} view={mine ?? focus ?? base} me={me} editable={fixing} googlePois={around?.reply?.source === "google"}
            onSelect={select} onMarkerMoved={(aid, lat, lon) => patch(aid, { lat, lon, source: "manual", status: "verified" })} />
          {tour && day && (
            <div className="map-tour" role="group" aria-label="Visite de la journée">
              <button type="button" aria-label="Étape précédente" disabled={tour.n === 0} onClick={() => go(tour.n - 1, false)}><ChevronLeft size={20} /></button>
              <button type="button" aria-label={tour.playing ? "Pause" : "Lecture"} onClick={() => (tour.playing ? setTour({ ...tour, playing: false }) : go(tour.n + 1 < visited.length ? tour.n + 1 : 0, true))}>{tour.playing ? <Pause size={18} /> : <Play size={18} />}</button>
              <p role="status"><small>Étape {tour.n + 1} sur {visited.length}</small><strong>{actById.get(visited[tour.n])?.name}</strong></p>
              <button type="button" aria-label="Étape suivante" disabled={tour.n + 1 >= visited.length} onClick={() => go(tour.n + 1, false)}><ChevronRight size={20} /></button>
              <button type="button" aria-label="Quitter la visite" onClick={() => pickDay(day.id)}><X size={18} /></button>
            </div>
          )}
          {wish && !tour && (
            <WishCard key={wish.id} tripId={id} wish={wish} place={placeOf(wish)} hours={locById.get(wish.id)?.opening_hours ?? null}
              when={(plannedIn.get(wish.id) ?? []).map((w) => `Jour ${w.n}, ${SLOT_TEXT[w.slot] ?? w.slot}`)}
              votes={votes.filter((v) => v.activity_id === wish.id).flatMap((v) => { const p = people.find((x) => x.id === v.participant_id); return p ? [{ name: p.display_name, color: p.color, priority: v.priority }] : []; })}
              days={dayOptions} defaultDay={day?.id ?? nearSelected?.near.day.id ?? days.find((d) => d.city && d.city === wish.city)?.id ?? days[0]?.id ?? ""} busy={busy}
              onAdd={(dayId) => { const d = days.find((x) => x.id === dayId); if (d) addToDay(wish, d, nearSelected?.near.day.id === d.id ? nearSelected.near.item : undefined); }}
              located={locById.has(wish.id)} kind={around?.anchor === wish.id ? around.kind : null} nearbyState={nearbyState} onKind={(k) => lookAround(wish, k)}
              onClose={() => { setSelected(""); setAround(null); }} />
          )}
          {poi && anchor && (
            <PoiCard key={poi.id} poi={poi} google={around?.reply?.source === "google"} city={anchor.city} from={anchor.name} busy={busy} onWish={poiToWish} onClose={() => setSelected(anchor.id)} />
          )}
        </div>

        <aside className="map-side" aria-label={day ? "Déroulé de la journée" : "Résumé du voyage"}>
          {tracking && (
            <section className="map-block">
              <h3>Autour de moi</h3>
              {!me ? <p role="status">Recherche de ta position…</p>
                : farAway ? <p>Tu es à {distanceLabel(closest[0].m)} de l&apos;envie la plus proche. Reviens ici une fois sur place !</p>
                : closest.length === 0 ? <p>Aucune envie n&apos;a encore de position.</p>
                : (
                  <ul className="map-near">
                    {closest.map(({ a, m }) => (
                      <li key={a.id}><p><button type="button" className="map-link" onClick={() => goTo(a.id)}>{a.name}</button>, à {distanceLabel(m)}{!plannedIn.has(a.id) && " (pas au programme)"}</p></li>
                    ))}
                  </ul>
                )}
              <p className="map-small">Ta position reste sur ton appareil : elle n&apos;est ni enregistrée ni partagée. Distances à vol d&apos;oiseau.</p>
            </section>
          )}

          {around?.reply && anchor && pois.length > 0 && (
            <section className="map-block">
              <h3>Autour de {anchor.name}</h3>
              <ul className="map-pois">
                {pois.slice(0, 8).map((p) => (
                  <li key={p.id}><button type="button" className="map-link" onClick={() => select(`poi:${p.id}`)}>{p.name}</button><span>{[p.type, p.rating != null && `★ ${p.rating.toLocaleString("fr-FR")}`, distanceLabel(p.distance_m)].filter(Boolean).join(" · ")}</span></li>
                ))}
              </ul>
              {around.reply.note && <p className="map-small">{around.reply.note}</p>}
              <p className="map-small" translate="no">{around.reply.source === "google" ? "Google Maps" : "© OpenStreetMap contributors"}</p>
            </section>
          )}

          {day ? (
            <>
              <section className="map-block">
                <h2 className="first-letter:uppercase">{new Date(day.day_date + "T00:00:00").toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" })}</h2>
                {total > 0 && <p className="map-small">{distanceLabel(total)} au total, à vol d&apos;oiseau</p>}
                {visited.length > 1 && !tour && <button type="button" className="map-btn map-btn-main" onClick={() => { go(0, true); stage.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }); }}><Play size={16} />Parcourir la journée</button>}
                {steps.length === 0 && <p>Journée libre : rien n&apos;est encore prévu.</p>}
                <ol className="map-steps">
                  {steps.map((i, n) => {
                    const a = i.activity_id ? actById.get(i.activity_id) : undefined;
                    const rank = steps.slice(0, n + 1).filter((x) => x.activity_id).length;
                    const next = steps.slice(n + 1).find((x) => x.activity_id), b = next?.activity_id ? actById.get(next.activity_id) : undefined;
                    const pa = a && locById.get(a.id), pb = b && locById.get(b.id);
                    const leg = a && b ? legs[legKey(a.id, b.id)] : undefined;
                    return (
                      <li key={i.id}>
                        <div className="map-step" data-selected={Boolean(a) && a?.id === selected}>
                          {a ? <span className="step-no" style={{ background: colorOf(day.city).fg }}>{rank}</span> : <span className="step-no step-free" aria-hidden="true">·</span>}
                          <div>
                            {a ? <button type="button" className="map-link" onClick={() => goTo(a.id)}>{a.name}</button> : <span>{i.title}</span>}
                            <small>{SLOT_TEXT[i.slot] ?? i.slot}{a && !pa && " · sans position"}</small>
                          </div>
                        </div>
                        {a && b && a.id !== b.id && pa && pb && (
                          <p className="map-leg">
                            <button type="button" aria-label={`Montrer le trajet de ${a.name} à ${b.name}`} onClick={() => { select(`trajet:${day.day_date}:${pairsIn(day).findIndex((p) => p.from === a.id && p.to === b.id)}`); stage.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }); }}>
                              {leg?.minutes != null ? <><Footprints size={14} />{leg.minutes} min à pied ({leg.km.toLocaleString("fr-FR")} km)</> : meters(pa, pb) <= FOOT_M ? <><Footprints size={14} />{distanceLabel(meters(pa, pb))} à vol d&apos;oiseau</> : <><Train size={14} />{distanceLabel(meters(pa, pb))} à vol d&apos;oiseau</>}
                            </button>
                            <a href={mapsTransitUrl(placeQuery(placeOf(a)), placeQuery(placeOf(b)))} {...EXT}>Transports</a>
                          </p>
                        )}
                      </li>
                    );
                  })}
                </ol>
                {lines.length > 0 && <p className="map-small">Trait plein : chemin à pied dans les rues. Pointillés : trop loin à pied, ouvre « Transports » pour le métro ou le train. Itinéraires : <a href="https://routing.openstreetmap.de/about.html" {...EXT} className="underline">FOSSGIS</a>, données OpenStreetMap (<a href="https://www.openstreetmap.org/fixthemap" {...EXT} className="underline">signaler une erreur</a>).</p>}
              </section>
              {better && (
                <section className="map-block map-alert">
                  <h3><Route size={18} />Beaucoup d&apos;allers-retours</h3>
                  <p>Cette journée fait {distanceLabel(better.before)} à vol d&apos;oiseau. Dans cet ordre, elle en ferait {distanceLabel(better.after)} :</p>
                  <p className="map-order">{better.order.map((k) => steps[k]).filter((i) => i.activity_id).map((i) => i.title).join(" → ")}</p>
                  <button type="button" className="map-btn map-btn-main" disabled={busy} onClick={reorder}>Appliquer cet ordre</button>
                  <p className="map-small">Vérifie les horaires d&apos;ouverture et les réservations avant. Les repas et les soirées ne bougent pas, et l&apos;ancienne version reste restaurable.</p>
                </section>
              )}
            </>
          ) : days.length > 0 ? (
            <section className="map-block">
              <h2>Le voyage</h2>
              <ul className="map-overview">
                {days.map((d, n) => {
                  const count = itemsOf(d).filter((i) => i.activity_id).length, m = pathMeters(pointsOf(d));
                  return (
                    <li key={d.id}><button type="button" onClick={() => pickDay(d.id)}>
                      <span className="map-dot" style={{ background: colorOf(d.city).fg }} />
                      <strong>Jour {n + 1}{d.city && ` · ${d.city}`}</strong>
                      <small>{count === 0 ? "journée libre" : `${count} étape${count > 1 ? "s" : ""}${m > 0 ? `, ${distanceLabel(m)}` : ""}`}</small>
                    </button></li>
                  );
                })}
              </ul>
              {unplanned.length > 0 && <p className="map-small"><span className="map-dot" style={{ background: OFF_COLOR }} /> {plural(unplanned.length, "envie")} pas encore au programme</p>}
            </section>
          ) : loaded && (
            <section className="map-block">
              <h2>Pas encore de programme</h2>
              <p>Une fois le programme généré, tu verras ici chaque journée, ses trajets et les envies à proximité.</p>
              <Link href={`/trip/${id}/programme`} className={button}>Générer le programme</Link>
            </section>
          )}
          {nearList}
          {loaded && missing.length > 0 && (
            <section className="map-block">
              <h3>{plural(missing.length, "envie")} sans position</h3>
              <p className="map-small">{missing.map((a) => a.name).join(", ")}</p>
              <button type="button" className="map-btn" disabled={locating} onClick={geocode}>Chercher sur la carte</button>
            </section>
          )}
          {progress && <p role="status" className="map-small">{progress}</p>}
        </aside>
      </div>

      {located.length > 0 && (
        <details className="map-fix" open={fixing} onToggle={(e) => setFixing(e.currentTarget.open)}>
          <summary>Corriger les positions</summary>
          <p>Les positions viennent d&apos;OpenStreetMap et peuvent être approximatives. Tant que cette partie est ouverte, tu peux glisser un repère à sa vraie place.</p>
          <ul>
            {located.map((a) => {
              const l = locById.get(a.id)!;
              return (
                <li key={a.id}>
                  <button type="button" className="map-link" onClick={() => goTo(a.id)}>{a.name}</button>
                  {l.label && <small>{l.label}</small>}
                  <span>
                    {l.status === "verified" ? "Position vérifiée" : <button type="button" className="underline" onClick={() => patch(a.id, { status: "verified" })}>Confirmer</button>}
                    <a href={mapsSearchUrl(placeOf(a))} {...EXT} className="underline">Comparer sur Google Maps</a>
                  </span>
                </li>
              );
            })}
          </ul>
        </details>
      )}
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
