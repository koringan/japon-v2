// Chargement de la carte Google (Maps JavaScript API). Clé publique, à restreindre par référent HTTP dans Google Cloud :
// elle est visible dans le navigateur, contrairement à GOOGLE_MAPS_API_KEY (serveur) qui sert à Places.
// Sans NEXT_PUBLIC_GOOGLE_MAPS_API_KEY, le site garde la carte OpenStreetMap.
export const GOOGLE_MAPS_KEY = (process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY ?? "").trim();
// Les repères avancés exigent un identifiant de carte. DEMO_MAP_ID est l'identifiant de démonstration de Google ; un vrai
// identifiant (gratuit, créé dans « Gestion des cartes » de Google Cloud) se règle avec NEXT_PUBLIC_GOOGLE_MAP_ID.
export const GOOGLE_MAP_ID = (process.env.NEXT_PUBLIC_GOOGLE_MAP_ID ?? "").trim() || "DEMO_MAP_ID";

declare global {
  interface Window { gm_authFailure?: () => void; __japanGmapsReady?: () => void }
}

let loading: Promise<void> | null = null;
const authListeners = new Set<() => void>();

// Google appelle gm_authFailure quand la clé est refusée (référent non autorisé, API non activée, facturation absente…).
export function onGoogleAuthFailure(cb: () => void) {
  authListeners.add(cb);
  return () => { authListeners.delete(cb); };
}

export function loadGoogleMaps(): Promise<void> {
  if (typeof window === "undefined" || !GOOGLE_MAPS_KEY) return Promise.reject(new Error("Carte Google non configurée."));
  if (typeof window.google?.maps?.importLibrary === "function") return Promise.resolve();
  loading ??= new Promise<void>((resolve, reject) => {
    window.gm_authFailure = () => {
      console.error("Google Maps : clé refusée (vérifie les référents autorisés, l'activation de « Maps JavaScript API » et la facturation).");
      authListeners.forEach((cb) => cb());
    };
    window.__japanGmapsReady = () => resolve();
    const s = document.createElement("script");
    s.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(GOOGLE_MAPS_KEY)}&v=weekly&loading=async&language=fr&callback=__japanGmapsReady`;
    s.async = true;
    s.onerror = () => { loading = null; reject(new Error("Chargement de Google Maps impossible.")); };
    document.head.append(s);
  });
  return loading;
}
