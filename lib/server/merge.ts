// Actualisation du programme : on ajoute les envies pas encore placées sans toucher à ce qui existe déjà.
export type MItem = {
  slot: string; activity_id: string | null; title: string; duration_min: number | null;
  duration_source: string; budget_eur: number | null; notes: string | null;
};
export type MDay = { date: string; city: string | null; notes: string | null; items: MItem[] };
export type Todo = { id: string; name: string; city?: string | null; duration_min?: number | null; budget_eur?: number | null };
export type Placement = { activity_id?: string; date?: string; slot?: string; notes?: string };

const SLOTS = ["matin", "midi", "apres_midi", "soir"];
const clip = (v: unknown, n: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, n) : null);

export function mergePlacements(base: MDay[], placements: Placement[], todo: Todo[], dates: string[], maxPerDay = 8) {
  const days: MDay[] = base.map((d) => ({ ...d, items: [...d.items] }));
  const waiting = new Map(todo.map((t) => [t.id, t] as const));
  let added = 0;
  for (const p of placements) {
    const act = p.activity_id ? waiting.get(p.activity_id) : undefined;
    if (!act || !p.date || !dates.includes(p.date) || !SLOTS.includes(p.slot as string)) continue;
    let day = days.find((d) => d.date === p.date);
    if (!day) {
      day = { date: p.date, city: clip(act.city, 80), notes: null, items: [] };
      days.push(day);
      days.sort((a, b) => a.date.localeCompare(b.date));
    }
    if (day.items.length >= maxPerDay) continue;
    day.items.push({
      slot: p.slot as string, activity_id: act.id, title: clip(act.name, 200) ?? "Activité", duration_min: act.duration_min ?? null,
      duration_source: act.duration_min ? "user" : "estimated", budget_eur: act.budget_eur ?? null, notes: clip(p.notes, 300),
    });
    waiting.delete(act.id);
    added++;
  }
  return { days, added, remaining: [...waiting.values()] };
}

// L'IA renvoie parfois deux fois la même date (ce qui afficherait deux « Jour » identiques) : on regroupe.
export function mergeSameDates<D extends { date: string; items: unknown[] }>(days: D[]): D[] {
  const byDate = new Map<string, D>();
  for (const d of days) {
    const cur = byDate.get(d.date);
    if (cur) cur.items.push(...d.items);
    else byDate.set(d.date, { ...d, items: [...d.items] });
  }
  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
}

// Une date oubliée par l'IA devient une journée libre, pour que le programme couvre tout le voyage.
export function fillDates<D extends { date: string }>(days: D[], dates: string[], empty: (date: string) => D): D[] {
  const known = new Map(days.map((d) => [d.date, d] as const));
  return dates.map((date) => known.get(date) ?? empty(date));
}
