// Mode « Aujourd'hui » : calculs purs (sans réseau ni React), testés par scripts/test-today.mjs.
export const DAY_SLOTS = ["matin", "midi", "apres_midi", "soir"];

const two = (n: number) => String(n).padStart(2, "0");

// Date du jour selon l'horloge de l'appareil : sur place, c'est l'heure japonaise.
export const isoToday = (now: Date) => `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;

// Créneau en cours, comme dans le programme.
export function slotAt(now: Date) {
  const m = now.getHours() * 60 + now.getMinutes();
  return m < 11 * 60 + 30 ? "matin" : m < 14 * 60 ? "midi" : m < 18 * 60 ? "apres_midi" : "soir";
}

type Step = { slot: string; activity_id: string | null; title: string };

export const inOrder = <T extends { slot: string }>(items: T[]) =>
  [...items].sort((a, b) => DAY_SLOTS.indexOf(a.slot) - DAY_SLOTS.indexOf(b.slot));

// Repère d'une étape cochée : ne dépend pas de la version, donc une étape cochée le reste si le programme est actualisé.
export const stepKey = (date: string, s: Step) => `${date}|${s.activity_id ?? s.title}`;

// Prochaine étape : la première non cochée du créneau en cours ou d'un créneau suivant ; null si la journée est finie.
export function nextStep<T extends Step>(steps: T[], date: string, slot: string, done: string[]): T | null {
  const from = DAY_SLOTS.indexOf(slot);
  return inOrder(steps).find((s) => DAY_SLOTS.indexOf(s.slot) >= from && !done.includes(stepKey(date, s))) ?? null;
}
