// Contrat commun aux deux cartes (Google et OpenStreetMap) : la page ne dépend d'aucune des deux bibliothèques.
export type MapMarker = { id: string; lat: number; lon: number; color: string; popup: string;
  category: string;
  // Rang dans la journée choisie (« 2 », ou « 1·4 » si on y revient) ; absent hors de cette journée.
  step?: string;
  // Repère d'un autre jour : estompé.
  faded?: boolean;
};
export type MapPoint = { lat: number; lon: number };
export type TripMapProps = {
  markers: MapMarker[];
  // Étapes d'un jour, dans l'ordre : tracées en ligne droite (ce n'est pas un itinéraire).
  line: MapPoint[];
  // Appelé quand l'utilisateur lâche un repère à un nouvel endroit.
  onMarkerMoved: (id: string, lat: number, lon: number) => void;
};
export const MAP_BOX = "h-[55vh] min-h-[360px] w-full overflow-hidden rounded-2xl border border-stone-300 shadow-sm sm:h-[65vh]";
