"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import type { SupabaseClient } from "@supabase/supabase-js";
import { Check, Circle, MapPin, Navigation, X } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { PlacePhoto } from "@/components/PlaceThumbnail";
import { mapsGoUrl, mapsSearchUrl, placeQuery, type Place } from "@/lib/maps";
import { DAY_SLOTS, inOrder, isoToday, nextStep, slotAt, stepKey } from "@/lib/today";
import { cityColors } from "@/lib/cityColors";
import { cacheGet, useCacheSnapshot } from "@/lib/pageCache";
import { fetchLatestVersionContent } from "@/lib/versionContent";

type Day = { id: string; day_date: string; city: string | null; notes: string | null };
type Item = { id: string; day_id: string; activity_id: string | null; slot: string; title: string; duration_min: number | null; notes: string | null };
type Act = { id: string; name: string; place: string | null; city: string | null; category: string };
type Content = { days: Day[]; items: Item[] };

const SLOT_NAMES = ["Matin", "Midi", "Après-midi", "Soirée"];
const slotName = (s: string) => SLOT_NAMES[DAY_SLOTS.indexOf(s)] ?? s;
const longDate = (iso: string) => new Date(iso + "T00:00:00").toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });
// Une pause ou du temps libre n'a pas d'adresse : pas de lien d'itinéraire.
const NOLINK = /libre|repos|pause|temps|détente|sieste/i;

// Étapes cochées : gardées sur cet appareil seulement (confort personnel, pas une donnée du groupe).
function readDone(tripId: string): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(`jtp-fait:${tripId}`) ?? "[]");
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

// La journée en cours pendant le voyage : prochaine étape, itinéraire et liste du jour.
// `preview` montre le premier jour avant le départ, pour découvrir l'écran.
export default function TodayCard({ tripId, version, acts, manual, preview, onClosePreview }: {
  tripId: string; version: number | null; acts: Act[]; manual: Record<string, { lat: number; lon: number }>;
  preview: boolean; onClosePreview: () => void;
}) {
  const [content, setContent] = useState<Content | null>(() => cacheGet<Content>(`jour:${tripId}`) ?? null);
  const [failed, setFailed] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const [done, setDone] = useState<string[]>(() => (typeof window === "undefined" ? [] : readDone(tripId)));

  useEffect(() => {
    let active = true;
    fetchLatestVersionContent<Day, Item>(supabase() as SupabaseClient, tripId, "id,day_date,city,notes", "id,day_id,activity_id,slot,title,duration_min,notes")
      .then((r) => {
        if (!active) return;
        setFailed(Boolean(r.error));
        if (!r.error) setContent({ days: r.days, items: r.items });
      })
      .catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [tripId, version]);
  useCacheSnapshot(`jour:${tripId}`, content, content !== null);

  // L'heure avance, et un téléphone rouvert le lendemain doit afficher le bon jour.
  useEffect(() => {
    const tick = () => setNow(new Date());
    const timer = setInterval(tick, 60_000);
    document.addEventListener("visibilitychange", tick);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", tick); };
  }, []);

  if (!content) return (
    <section className="mk-card today"><p role="status">{failed ? "La journée n'a pas pu être chargée. Vérifie ta connexion, puis recharge la page." : "Chargement de la journée…"}</p></section>
  );
  const { days, items } = content;
  const date = preview ? days[0]?.day_date : isoToday(now);
  const idx = days.findIndex((d) => d.day_date === date);
  const day = days[idx];
  if (!day) return preview ? null : (
    <section className="mk-card today">
      <h2>Aujourd&apos;hui</h2>
      <p>Rien n&apos;est prévu ce jour dans le programme. <Link href={`/trip/${tripId}/programme`} className="underline">Voir le programme</Link></p>
    </section>
  );

  const steps = inOrder(items.filter((i) => i.day_id === day.id));
  // En aperçu, rien n'est enregistré : on montre la journée telle qu'elle commencera.
  const ticked = preview ? [] : done;
  const next = nextStep(steps, day.day_date, preview ? "matin" : slotAt(now), ticked);
  const actOf = (i: Item) => (i.activity_id ? acts.find((a) => a.id === i.activity_id) : undefined);
  const placeOf = (i: Item): Place => {
    const a = actOf(i);
    return { name: a?.name ?? i.title, place: a?.place, city: a?.city ?? day.city, manual: i.activity_id ? manual[i.activity_id] : undefined };
  };
  const linked = (i: Item) => Boolean(i.activity_id) || !NOLINK.test(i.title);
  const tomorrow = days[idx + 1];
  const first = tomorrow && inOrder(items.filter((i) => i.day_id === tomorrow.id))[0];
  const color = cityColors(days.map((d) => d.city))(day.city);

  function toggle(i: Item) {
    const k = stepKey(day.day_date, i);
    // Relu avant d'écrire : un autre onglet a pu cocher entre-temps.
    const cur = readDone(tripId);
    const out = cur.includes(k) ? cur.filter((x) => x !== k) : [...cur, k];
    setDone(out);
    try { localStorage.setItem(`jtp-fait:${tripId}`, JSON.stringify(out)); } catch { /* navigation privée : coché jusqu'au rechargement */ }
  }

  const nextAct = next ? actOf(next) : undefined;
  return (
    <section className="mk-card today" aria-labelledby="aujourdhui">
      <header className="today-head">
        <div>
          <p className="today-kicker">{preview ? "Aperçu du premier jour" : "Aujourd'hui"} · Jour {idx + 1} sur {days.length}</p>
          <h2 id="aujourdhui">{longDate(day.day_date)}</h2>
        </div>
        {day.city && <span className="today-city" style={{ background: color.bg, color: color.fg }}><MapPin size={15} />{day.city}</span>}
        {preview && <button type="button" className="today-close" onClick={onClosePreview}><X size={16} />Fermer l&apos;aperçu</button>}
      </header>
      {day.notes && <p className="today-notes">{day.notes}</p>}

      <div className="today-body">
        <div className="today-next">
          {next ? (
            <>
              {nextAct && (
                <div className="today-photo">
                  <PlacePhoto name={nextAct.name} place={nextAct.place} city={nextAct.city ?? day.city} category={nextAct.category} tripId={tripId} activityId={nextAct.id} />
                </div>
              )}
              <div className="today-next-text">
                <p className="today-kicker">Prochaine étape · {slotName(next.slot)}</p>
                <h3>{next.title}</h3>
                {next.duration_min && <p>Environ {next.duration_min} min sur place</p>}
                {next.notes && <p>{next.notes}</p>}
                <div className="today-actions">
                  {linked(next) && <a href={mapsGoUrl(placeQuery(placeOf(next)))} target="_blank" rel="noopener noreferrer" className="mk-pink-btn"><Navigation size={18} />Y aller</a>}
                  {!preview && <button type="button" className="btn-ghost" onClick={() => toggle(next)}><Check size={18} />C&apos;est fait</button>}
                </div>
              </div>
            </>
          ) : (
            <div className="today-next-text">
              <h3>{steps.length ? "Journée terminée" : "Journée libre"}</h3>
              <p>{steps.length ? "Il n'y a plus d'étape prévue aujourd'hui." : "Aucune étape n'est prévue aujourd'hui."}</p>
            </div>
          )}
        </div>

        {steps.length > 0 && (
          <ol className="today-steps">
            {steps.map((i) => {
              const ok = ticked.includes(stepKey(day.day_date, i));
              return (
                <li key={i.id} data-done={ok} data-next={i === next}>
                  <button type="button" disabled={preview} aria-pressed={ok} aria-label={`${i.title} : ${ok ? "fait" : "marquer comme fait"}`} onClick={() => toggle(i)}>
                    {ok ? <Check size={18} /> : <Circle size={18} />}
                  </button>
                  <span className="today-slot">{slotName(i.slot)}</span>
                  {linked(i) ? <a href={mapsSearchUrl(placeOf(i))} target="_blank" rel="noopener noreferrer">{i.title}</a> : <span>{i.title}</span>}
                </li>
              );
            })}
          </ol>
        )}
      </div>

      <footer className="today-foot">
        {tomorrow && <p>{preview ? "Le lendemain" : "Demain"} : {[tomorrow.city, first?.title ?? "journée libre"].filter(Boolean).join(", ")}</p>}
        <p>
          <Link href={`/trip/${tripId}/programme#jour-${day.day_date}`}>Toute la journée</Link>
          <Link href={`/trip/${tripId}/carte?jour=${day.day_date}`}>Voir sur la carte</Link>
        </p>
      </footer>
    </section>
  );
}
