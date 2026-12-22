import { str, int } from "./context";
import { mergeSameDates } from "./merge";

export const SLOTS = ["matin", "midi", "apres_midi", "soir"];

export type RawDay = {
  date?: string; city?: string; notes?: string;
  items?: { slot?: string; activity_id?: string | null; title?: string; duration_min?: number; notes?: string }[];
};
type Act = { id: string; name: string; status?: string; duration_min?: number | null; budget_eur?: number | null };

export function tripDates(start: string | null, end: string | null) {
  const dates: string[] = [];
  if (!start || !end) return dates;
  const last = new Date(end + "T00:00:00Z");
  for (let d = new Date(start + "T00:00:00Z"); d <= last && dates.length <= 31; d.setUTCDate(d.getUTCDate() + 1)) {
    dates.push(d.toISOString().slice(0, 10));
  }
  return dates.length > 31 ? [] : dates;
}

// Valide une proposition de l'IA : dates du voyage, créneaux autorisés, activités connues uniquement.
export function sanitizeDays(raw: RawDay[] | undefined, dates: string[], known: Map<string, Act>) {
  return mergeSameDates((Array.isArray(raw) ? raw : []).filter((d) => d?.date && dates.includes(d.date)).map((d) => ({
    date: d.date as string,
    city: str(d.city, 80),
    notes: str(d.notes, 400),
    items: (Array.isArray(d.items) ? d.items : []).slice(0, 8).filter((i) => SLOTS.includes(i.slot as string) && str(i.title, 200)).map((i) => {
      const act = i.activity_id ? known.get(i.activity_id) : undefined;
      return {
        slot: i.slot as string, activity_id: act?.id ?? null, title: str(act?.name ?? i.title, 200) as string,
        duration_min: act?.duration_min ?? int(i.duration_min), duration_source: act?.duration_min ? "user" : "estimated",
        budget_eur: act?.budget_eur ?? null, notes: str(i.notes, 300),
      };
    }),
  })));
}

type Day = ReturnType<typeof sanitizeDays>[number];

export function summarize(
  people: { id: string; display_name: string }[], acts: { id: string; name: string }[],
  votes: { activity_id: string; participant_id: string; priority: string }[], days: Day[], notes: string,
) {
  const placed = new Set(days.flatMap((d) => d.items.map((i) => i.activity_id)).filter(Boolean));
  return {
    fairness: people.map((p) => {
      const ess = acts.filter((a) => votes.some((v) => v.activity_id === a.id && v.participant_id === p.id && v.priority === "essential"));
      return { name: p.display_name, essential: ess.length, retained: ess.filter((a) => placed.has(a.id)).length };
    }),
    unplaced: acts.filter((a) => !placed.has(a.id)).map((a) => ({ name: a.name, reason: "Non placée dans cette version.", alternative: null })),
    conflicts: [] as string[],
    notes,
    model: process.env.GEMINI_MODEL,
  };
}
