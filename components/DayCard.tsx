import { MapPin, Footprints, Train, Sunrise, Sun, Sunset, Moon, type LucideIcon } from "lucide-react";
import { CategoryBadge, catStyle } from "@/components/CategoryBadge";
import PlaceThumbnail from "@/components/PlaceThumbnail";
import { STATUSES, label } from "@/lib/activities";
import { mapsSearchUrl, mapsTransitUrl, placeQuery, type Place } from "@/lib/maps";

export type Item = {
  id: string; day_id: string; activity_id: string | null; slot: string; title: string;
  duration_min: number | null; duration_source: string; budget_eur: number | null; notes: string | null;
};
export type ActInfo = { name: string; city: string | null; place: string | null; category?: string; status?: string; manual?: { lat: number; lon: number } };
export type Leg = { from: string; to: string; km: number; minutes: number | null };

const SLOTS: Record<string, [string, LucideIcon]> = { matin: ["Matin", Sunrise], midi: ["Midi", Sun], apres_midi: ["Après-midi", Sunset], soir: ["Soirée", Moon] };
const ORDER = Object.keys(SLOTS);
const NOLINK = /libre|repos|pause|temps|détente|sieste/i;
const LINK = "inline-flex items-center gap-1 underline underline-offset-2";
const EXT = { target: "_blank", rel: "noopener noreferrer" } as const;

// Une journée du programme, façon page de carnet : frise, polaroïds, tampons de statut, liens Google Maps.
export default function DayCard(props: {
  index: number; date: string; city: string | null; notes: string | null; items: Item[]; prevCity: string | null;
  acts: Record<string, ActInfo>; legs: Record<string, Leg>; arrival?: string | null; departure?: string | null;
  isFirst: boolean; isLast: boolean; tripId?: string; cityColor?: { bg: string; fg: string };
}) {
  const { index, date, city, notes, prevCity, acts, legs, arrival, departure, isFirst, isLast } = props;
  const seq = [...props.items].sort((a, b) => ORDER.indexOf(a.slot) - ORDER.indexOf(b.slot));
  const total = seq.reduce((s, i) => s + (i.budget_eur ?? 0), 0);
  const placeOf = (i: Item): Place => {
    const a = i.activity_id ? acts[i.activity_id] : undefined;
    return { name: a?.name ?? i.title, place: a?.place, city: a?.city ?? city, manual: a?.manual };
  };
  const dateLabel = new Date(date + "T00:00:00").toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });

  return (
    <div className="space-y-2">
      {prevCity && city && prevCity !== city && (
        <p className="rounded-2xl bg-sakura-100 px-4 py-2 text-sm text-red-900">
          Changement de ville : {prevCity}, puis {city}. Le site ne calcule pas ce trajet :{" "}
          <a href={mapsTransitUrl(`${prevCity}, Japon`, `${city}, Japon`)} {...EXT} className={LINK}><Train size={14} />voir l&apos;itinéraire en transports</a>
        </p>
      )}
      {isFirst && arrival && seq[0] && (
        <p className="px-1 text-sm text-stone-700">
          Depuis l&apos;arrivée ({arrival}) :{" "}
          <a href={mapsTransitUrl(`${arrival}, Japon`, placeQuery(placeOf(seq[0])))} {...EXT} className={LINK}><Train size={14} />vers {seq[0].title}</a>
        </p>
      )}

      <section className="scrapbook-day-card card space-y-4 border border-stone-300 p-5">
        <header className="flex items-end justify-between gap-3">
          <div>
            <p className="hand text-lg leading-none text-red-800">Jour {index}</p>
            <h2 className="mt-1 text-2xl first-letter:uppercase">{dateLabel}</h2>
          </div>
          {city && <span className="chip" style={{ background: props.cityColor?.bg, color: props.cityColor?.fg }}><MapPin size={14} />{city}</span>}
        </header>
        {notes && <p className="hand text-stone-700">{notes}</p>}

        {seq.length === 0 && <p className="text-sm text-stone-700">Journée libre.</p>}
        <ol className="relative ml-2 space-y-1 border-l-2 border-dashed border-stone-300 pl-6">
          {seq.map((i, n) => {
            const a = i.activity_id ? acts[i.activity_id] : undefined;
            const cat = a?.category ?? (i.slot === "midi" ? "gastronomie" : undefined);
            const cs = catStyle(cat);
            const [slotName, SlotIcon] = SLOTS[i.slot] ?? [i.slot, Sun];
            const next = seq[n + 1];
            const leg = i.activity_id && next?.activity_id ? legs[`${i.activity_id}>${next.activity_id}`] : undefined;
            const status = a?.status && a.status !== "proposed" ? label(STATUSES, a.status) : null;
            return (
              <li key={i.id} className="relative">
                <span className="absolute -left-[33px] top-6 h-3.5 w-3.5 rounded-full border-2 border-white" style={{ background: cs.fg }} />
                <div className="flex gap-3 py-2">
                  <div className="polaroid" style={{ transform: `rotate(${n % 2 ? 2 : -2}deg)` }}>
                    {a ? (
                      <PlaceThumbnail name={a.name} place={a.place} city={a.city ?? city} category={a.category ?? cat ?? "culture"} size={84}
                        tripId={props.tripId} activityId={i.activity_id ?? undefined} />
                    ) : (
                      <div className="grid h-16 w-20 place-items-center" style={{ background: cs.bg }}>
                        <CategoryBadge category={cat} size={40} />
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-1.5 text-xs text-stone-500"><SlotIcon size={14} />{slotName}</p>
                    <h3 className="text-lg">{i.title}</h3>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      {i.duration_min && <span className="chip">{i.duration_min} min{i.duration_source === "estimated" ? " (estimé)" : ""}</span>}
                      {i.budget_eur != null && <span className="chip">{i.budget_eur === 0 ? "Gratuit" : `${i.budget_eur} €/pers.`}</span>}
                      {status && <span className="stamp">{status}</span>}
                    </div>
                    {i.notes && <p className="hand mt-1 text-sm text-stone-700">{i.notes}</p>}
                    {(i.activity_id || !NOLINK.test(i.title)) && (
                      <a href={mapsSearchUrl(placeOf(i))} {...EXT} className={LINK + " mt-1 text-sm"}><MapPin size={14} />Google Maps</a>
                    )}
                  </div>
                </div>
                {i.activity_id && next?.activity_id && i.activity_id !== next.activity_id && (
                  <p className="flex flex-wrap items-center gap-x-3 gap-y-1 py-1 text-xs text-stone-500">
                    {leg && <span className="inline-flex items-center gap-1"><Footprints size={14} />{String(leg.km).replace(".", ",")} km{leg.minutes ? `, ${leg.minutes} min à pied` : " à vol d'oiseau"}</span>}
                    <a href={mapsTransitUrl(placeQuery(placeOf(i)), placeQuery(placeOf(next)))} {...EXT} className={LINK}><Train size={14} />Itinéraire en transports</a>
                  </p>
                )}
              </li>
            );
          })}
        </ol>
        {total > 0 && <p className="text-sm text-stone-500">Budget des activités renseignées : {total} €/pers.</p>}
      </section>

      {isLast && departure && seq.length > 0 && (
        <p className="px-1 text-sm text-stone-700">
          Vers le départ ({departure}) :{" "}
          <a href={mapsTransitUrl(placeQuery(placeOf(seq[seq.length - 1])), `${departure}, Japon`)} {...EXT} className={LINK}>
            <Train size={14} />depuis {seq[seq.length - 1].title}
          </a>
        </p>
      )}
    </div>
  );
}
