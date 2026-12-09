// Liens Google Maps (« Maps URLs ») : aucune clé d'API, aucune donnée envoyée à Google avant le clic.
export type Place = { name?: string | null; place?: string | null; city?: string | null; manual?: { lat: number; lon: number } };

// Google recommande « nom, adresse » ; les coordonnées ne servent que si la position a été corrigée à la main.
export function placeQuery(p: Place) {
  if (p.manual) return `${p.manual.lat},${p.manual.lon}`;
  return [p.name, p.place, p.city, "Japon"].filter(Boolean).join(", ");
}

export const mapsSearchUrl = (p: Place) =>
  `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(placeQuery(p))}`;

export const mapsTransitUrl = (from: string, to: string) =>
  `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(from)}&destination=${encodeURIComponent(to)}&travelmode=transit`;
