// Contrat commun aux deux cartes (Google et OpenStreetMap) : la page ne dépend d'aucune des deux bibliothèques.
export type MapPoint = { lat: number; lon: number };
export type MapMarker = MapPoint & {
  id: string; color: string; label: string; category: string;
  // Rang dans la journée choisie (« 2 », ou « 1·4 » si on y revient) ; absent hors de cette journée.
  step?: string;
  // Repère d'un autre jour : estompé.
  faded?: boolean;
  selected?: boolean;
  // Restaurant, café… trouvé autour d'une envie : petit repère rond, jamais déplaçable.
  poi?: boolean;
  // Étiquette posée au milieu d'un trajet (« 16 min »).
  leg?: "walk" | "far";
};
// walk : vrai chemin à pied ; far : lieux éloignés, trait courbe indicatif ; hop : passage d'une ville à l'autre.
export type MapLine = { id: string; kind: "walk" | "far" | "hop"; color: string; points: MapPoint[]; active?: boolean };
export type TripMapProps = {
  markers: MapMarker[];
  lines: MapLine[];
  // Zone à montrer : la carte se recadre quand `key` change, et seulement là.
  // `lift` : laisse de la place en bas, où s'affiche la fiche du lieu ; `close` : vue rapprochée et inclinée.
  view: { key: string; points: MapPoint[]; lift?: boolean; close?: boolean };
  // Position de l'utilisateur, si « Autour de moi » est activé.
  me: MapPoint | null;
  // Les repères ne se déplacent que pendant la correction des positions (sinon, un geste de trop suffisait).
  editable: boolean;
  onSelect: (id: string) => void;
  onMarkerMoved: (id: string, lat: number, lon: number) => void;
};
export const MAP_BOX = "map-canvas";
export const MAX_ZOOM = 15;
// Rassemble les coordonnées en rectangle [ouest, sud, est, nord].
export function boundsOf(pts: MapPoint[]): [number, number, number, number] {
  const lon = pts.map((p) => p.lon), lat = pts.map((p) => p.lat);
  return [Math.min(...lon), Math.min(...lat), Math.max(...lon), Math.max(...lat)];
}
