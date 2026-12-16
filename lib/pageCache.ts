import { useEffect } from "react";

// Mémoire de session (onglet du navigateur, jamais écrite sur disque) : quand on revient sur une page d'un voyage déjà
// vue, ses données s'affichent tout de suite, puis la page se rafraîchit en arrière-plan comme d'habitude.
// Clé : « page:identifiant-du-voyage ». Aucune donnée n'est partagée entre voyages ni entre onglets du navigateur.
const store = new Map<string, unknown>();

export const cacheGet = <T,>(key: string) => store.get(key) as T | undefined;

// À appeler quand on quitte ou supprime un voyage : on n'en garde rien en mémoire.
export function cacheDrop(tripId: string) {
  for (const k of [...store.keys()]) if (k.endsWith(`:${tripId}`)) store.delete(k);
}

// Garde une copie de ce que la page affiche, une fois les vraies données arrivées (jamais un état vide ou en erreur).
export function useCacheSnapshot(key: string, snapshot: unknown, ready: boolean) {
  useEffect(() => {
    if (ready) store.set(key, snapshot);
  });
}
