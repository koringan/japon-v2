"use client";
import { useState } from "react";
import { Beer, CalendarPlus, Coffee, ExternalLink, Landmark, Navigation, Plus, Star, Utensils, X, type LucideIcon } from "lucide-react";
import PlaceThumbnail from "@/components/PlaceThumbnail";
import { CATEGORIES, PRIORITIES, label } from "@/lib/activities";
import { mapsGoUrl, mapsSearchUrl, placeQuery, type Place } from "@/lib/maps";
import { distanceLabel } from "@/lib/mapPlan";
import type { NearbyKind, NearbyPlace } from "@/lib/nearby";

const EXT = { target: "_blank", rel: "noopener noreferrer" } as const;
const KINDS: [NearbyKind, string, LucideIcon][] = [["restaurant", "Restaurants", Utensils], ["cafe", "Cafés", Coffee], ["sight", "À voir", Landmark], ["bar", "Bars", Beer]];

export type CardWish = { id: string; name: string; city: string | null; place: string | null; category: string; description: string | null; budget_eur: number | null };

// Fiche d'une envie, posée sur la carte.
export function WishCard(props: {
  tripId: string; wish: CardWish; place: Place; when: string[]; hours: string | null;
  votes: { name: string; color: string; priority: string }[];
  days: { id: string; text: string }[]; defaultDay: string; busy: boolean; onAdd: (dayId: string) => void;
  kind: NearbyKind | null; nearbyState: string; onKind: (k: NearbyKind) => void; located: boolean; onClose: () => void;
}) {
  const { wish, when, votes, days, busy } = props;
  const [day, setDay] = useState(props.defaultDay);
  return (
    <section className="map-card" aria-label={wish.name}>
      <button type="button" className="map-card-close" aria-label="Fermer la fiche" onClick={props.onClose}><X size={18} /></button>
      <div className="map-card-top">
        <div className="map-card-photo"><PlaceThumbnail name={wish.name} place={wish.place} city={wish.city} category={wish.category} fill creditLink tripId={props.tripId} activityId={wish.id} /></div>
        <div>
          <h2>{wish.name}</h2>
          <p className="wish-meta">{[wish.city, label(CATEGORIES, wish.category), wish.budget_eur === 0 ? "Gratuit" : wish.budget_eur != null && `${wish.budget_eur} €`].filter(Boolean).join(" · ")}</p>
          <p className="map-card-when" data-off={when.length === 0}>{when.length ? when.join(" et ") : "Pas encore au programme"}</p>
          {votes.length > 0 && (
            <span className="wish-voters">
              {votes.map((v) => {
                const text = `${v.name} : ${label(PRIORITIES, v.priority)}`;
                return <span key={v.name + v.color} role="img" aria-label={text} title={text} data-no={v.priority === "no"} style={{ background: v.color }}>{v.name.slice(0, 1).toUpperCase()}</span>;
              })}
            </span>
          )}
        </div>
      </div>
      {wish.description && <p className="map-card-text">{wish.description}</p>}
      {props.hours && <p className="map-card-text">Horaires (OpenStreetMap, à vérifier) : {props.hours}</p>}
      <div className="map-card-actions">
        <a href={mapsGoUrl(placeQuery(props.place))} {...EXT} className="map-btn map-btn-main"><Navigation size={16} />Y aller</a>
        <a href={mapsSearchUrl(props.place)} {...EXT} className="map-btn"><ExternalLink size={15} />Google Maps</a>
      </div>
      {when.length === 0 && days.length > 0 && (
        <div className="map-card-add">
          <select value={day} onChange={(e) => setDay(e.target.value)} aria-label="Jour où ajouter cette envie">
            {days.map((d) => <option key={d.id} value={d.id}>{d.text}</option>)}
          </select>
          <button type="button" className="map-btn" disabled={busy} onClick={() => props.onAdd(day)}><CalendarPlus size={16} />Ajouter</button>
        </div>
      )}
      {props.located && (
        <div className="map-card-kinds" role="group" aria-label="Montrer autour de ce lieu">
          <span>Autour :</span>
          {KINDS.map(([k, name, Icon]) => (
            <button key={k} type="button" aria-pressed={props.kind === k} onClick={() => props.onKind(k)}><Icon size={14} />{name}</button>
          ))}
        </div>
      )}
      {props.nearbyState && <p role="status" className="map-card-text">{props.nearbyState}</p>}
    </section>
  );
}

// Fiche d'un lieu alentour (restaurant, café…) trouvé avec « Autour ».
export function PoiCard({ poi, google, city, from, busy, onWish, onClose }: {
  poi: NearbyPlace; google: boolean; city: string | null; from: string; busy: boolean; onWish: () => void; onClose: () => void;
}) {
  const link = poi.mapsUri ?? mapsSearchUrl({ name: poi.name, city });
  return (
    <section className="map-card" aria-label={poi.name}>
      <button type="button" className="map-card-close" aria-label="Fermer la fiche" onClick={onClose}><X size={18} /></button>
      <h2>{poi.name}</h2>
      {poi.altName && <p lang="ja" className="wish-meta">{poi.altName}</p>}
      <p className="wish-meta">{[poi.type, poi.price, `à ${distanceLabel(poi.distance_m)} de ${from}`].filter(Boolean).join(" · ")}</p>
      {poi.rating != null && (
        <p className="map-card-rating"><Star size={15} fill="#ffb21f" color="#ffb21f" />{poi.rating.toLocaleString("fr-FR", { minimumFractionDigits: 1 })}{poi.reviews != null && ` (${poi.reviews.toLocaleString("fr-FR")} avis)`}</p>
      )}
      <div className="map-card-actions">
        <a href={link} {...EXT} className="map-btn map-btn-main"><ExternalLink size={15} />{google ? "Google Maps" : "Avis et photos"}</a>
        <button type="button" className="map-btn" disabled={busy} onClick={onWish}><Plus size={16} />Ajouter à nos envies</button>
      </div>
    </section>
  );
}
