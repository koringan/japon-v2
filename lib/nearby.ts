// Types et constantes de « À proximité », partagés par le serveur (OpenStreetMap, Google) et le navigateur.
export const NEARBY_KIND_IDS = ["restaurant", "cafe", "sight", "bar"] as const;
export type NearbyKind = (typeof NEARBY_KIND_IDS)[number];
export const isNearbyKind = (k: unknown): k is NearbyKind => typeof k === "string" && (NEARBY_KIND_IDS as readonly string[]).includes(k);

export type NearbyPlace = {
  id: string;
  name: string;
  // Nom local (japonais) quand il diffère du nom affiché : utile pour montrer l'adresse à un chauffeur ou la retrouver sur place.
  altName: string | null;
  type: string | null;
  // Notes : seulement avec Google. OpenStreetMap n'a ni notes ni avis.
  rating: number | null;
  reviews: number | null;
  price: string | null;
  distance_m: number;
  lat: number;
  lon: number;
  // Lien Google Maps exact (Google). Pour OpenStreetMap : null, le navigateur construit une recherche « nom, ville ».
  mapsUri: string | null;
  website: string | null;
};

export type NearbyReply = {
  source: "google" | "osm";
  places: NearbyPlace[];
  radius: number;
  // Présent quand Google était configuré mais n'a pas pu répondre (budget du jour, clé refusée…) : la liste vient alors d'OpenStreetMap.
  note?: string;
};
