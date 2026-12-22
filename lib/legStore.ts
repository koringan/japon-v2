// Trajets à pied déjà calculés, gardés dans le navigateur : revoir une journée ne redemande rien au serveur public de
// calcul d'itinéraires (une requête par seconde au plus). Seules des coordonnées de lieux sont enregistrées.
export type Leg = { from: string; to: string; km: number; minutes: number | null; path?: [number, number][] };
const KEY = "jtp-trajets-v1";
const MAX = 120;

export function readLegs(): Record<string, Leg> {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    return v && typeof v === "object" && !Array.isArray(v) ? v : {};
  } catch {
    return {};
  }
}

// On ne garde que les trajets complets (avec leur tracé) : les autres seront redemandés.
export function saveLegs(fresh: Record<string, Leg>) {
  const all = Object.entries({ ...readLegs(), ...Object.fromEntries(Object.entries(fresh).filter(([, l]) => l.path)) });
  try { localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(all.slice(-MAX)))); } catch { /* mémoire pleine ou navigation privée */ }
}
