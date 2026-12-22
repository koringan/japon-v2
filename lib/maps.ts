// Liens Google Maps (« Maps URLs ») : aucune clé d'API, aucune donnée envoyée à Google avant le clic.
import type { NearbyKind } from "@/lib/nearby";

export type Place = { name?: string | null; place?: string | null; city?: string | null; manual?: { lat: number; lon: number } };

// Google recommande « nom, adresse » ; les coordonnées ne servent que si la position a été corrigée à la main.
export function placeQuery(p: Place) {
  if (p.manual) return `${p.manual.lat},${p.manual.lon}`;
  return [p.name, p.place, p.city, "Japon"].filter(Boolean).join(", ");
}

export const mapsSearchUrl = (p: Place) =>
  `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(placeQuery(p))}`;

// Sans origine, Google Maps part de la position du téléphone.
export const mapsGoUrl = (to: string) =>
  `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(to)}&travelmode=transit`;

export const mapsTransitUrl = (from: string, to: string) =>
  `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(from)}&destination=${encodeURIComponent(to)}&travelmode=transit`;

// « À proximité » dans Google Maps. La recherche (`action=search`) n'a que `query` et `query_place_id` : pas de paramètre
// de centrage, la zone se donne donc dans le texte (comme l'exemple « pizza seattle wa » de la documentation).
// Aucune clé, aucun serveur OpenStreetMap : fonctionne même quand la liste intégrée est en panne.
export const NEARBY_MAPS_TERM: Record<NearbyKind, string> = {
  restaurant: "restaurants", cafe: "cafés", sight: "lieux à visiter", bar: "bars",
};
export const mapsNearbyUrl = (kind: NearbyKind, p: Place) =>
  `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${NEARBY_MAPS_TERM[kind]} près de ${placeQuery(p)}`)}`;
