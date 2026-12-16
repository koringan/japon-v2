export const CATEGORIES = [
  ["culture", "Culture et histoire"], ["gastronomie", "Gastronomie"], ["shopping", "Shopping"],
  ["nature", "Nature"], ["loisirs", "Loisirs"], ["musees", "Musées"], ["monuments", "Monuments"],
  ["insolite", "Expériences insolites"], ["nocturne", "Vie nocturne"], ["excursions", "Excursions"],
] as const;
export const PRIORITIES = [
  ["essential", "Indispensable"], ["high", "Très intéressant"], ["optional", "Facultatif"], ["no", "Pas pour moi"],
] as const;
// Poids des priorités pour classer les envies ; un refus pèse contre l'envie.
export const PRIORITY_WEIGHT: Record<string, number> = { essential: 3, high: 2, optional: 1, no: -1 };
export const STATUSES = [
  ["proposed", "Proposée"], ["kept", "Retenue"], ["confirmed", "Confirmée"], ["booked", "Réservée"], ["optional", "Facultative"],
] as const;

export const label = (list: readonly (readonly [string, string])[], key: string) =>
  list.find(([k]) => k === key)?.[1] ?? key;
