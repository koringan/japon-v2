import { supabase } from "@/lib/supabase";
import { fetchVersionContent } from "@/lib/versionContent";

const DAY = 86_400_000;
const utc = (iso: string) => Date.parse(iso + "T00:00:00Z");

// Nombre de jours entre deux dates « AAAA-MM-JJ » (calcul en UTC : pas d'effet du changement d'heure).
export const daysBetween = (a: string, b: string) => Math.round((utc(b) - utc(a)) / DAY);

export function shiftIso(date: string, days: number) {
  return new Date(utc(date) + days * DAY).toISOString().slice(0, 10);
}

// Toutes les dates du voyage, bornes comprises (31 jours au plus, comme côté serveur).
export function datesBetween(start?: string | null, end?: string | null) {
  if (!start || !end) return [];
  const n = daysBetween(start, end);
  return n < 0 || n > 30 ? [] : Array.from({ length: n + 1 }, (_, i) => shiftIso(start, i));
}

// Enregistre le dernier programme avec tous ses jours décalés, comme NOUVELLE version (l'ancienne reste restaurable).
// Renvoie l'identifiant de la version créée, ou null s'il n'y a pas encore de programme.
export async function shiftLatestItinerary(tripId: string, deltaDays: number): Promise<string | null> {
  const sb = supabase();
  const { data: ver, error: verError } = await sb.from("itinerary_versions").select("id,summary")
    .eq("trip_id", tripId).order("version_no", { ascending: false }).limit(1).maybeSingle();
  if (verError) throw verError;
  if (!ver) return null;
  const { data: days, error: daysError } = await sb.from("itinerary_days").select("id,day_date,city,notes").eq("version_id", ver.id).order("day_date");
  if (daysError) throw daysError;
  const ids = (days ?? []).map((d) => d.id);
  const { data: items, error: itemsError } = ids.length
    ? await sb.from("itinerary_items").select("day_id,slot,activity_id,title,duration_min,duration_source,budget_eur,notes").in("day_id", ids).order("position")
    : { data: [], error: null };
  if (itemsError) throw itemsError;
  const p_days = (days ?? []).map((d) => ({
    date: shiftIso(d.day_date, deltaDays), city: d.city, notes: d.notes,
    items: (items ?? []).filter((i) => i.day_id === d.id).map((i) => ({
      slot: i.slot, activity_id: i.activity_id, title: i.title, duration_min: i.duration_min,
      duration_source: i.duration_source, budget_eur: i.budget_eur, notes: i.notes,
    })),
  }));
  const { data: newId, error } = await sb.rpc("save_itinerary", {
    p_trip_id: tripId, p_label: "Dates décalées", p_source: "manual", p_summary: ver.summary ?? {}, p_days,
  });
  if (error) throw error;
  return newId as string;
}

// --- Modification à la main du programme ---------------------------------------------------------------------------

export const SLOT_ORDER = ["matin", "midi", "apres_midi", "soir"];
export type EditItem = {
  key: string; activity_id: string | null; slot: string; title: string; duration_min: number | null;
  duration_source: string; budget_eur: number | null; notes: string | null;
};
export type EditDay = { id: string; date: string; city: string | null; notes: string | null; items: EditItem[] };
type Summary = Record<string, unknown> & { unplaced?: { name: string; reason: string; alternative: string | null }[] };

// Résumé de la version modifiée : l'équité et les envies non placées sont recalculées ; les raisons données par l'IA
// pour une envie toujours non placée sont conservées, le reste (désaccords, notes) est repris tel quel.
export function summaryAfterEdit(
  old: Summary, people: { id: string; display_name: string }[], acts: { id: string; name: string }[],
  votes: { activity_id: string; participant_id: string; priority: string }[], days: EditDay[],
) {
  const placed = new Set(days.flatMap((d) => d.items.map((i) => i.activity_id)).filter(Boolean));
  const before = new Map((old.unplaced ?? []).map((u) => [u.name, u] as const));
  return {
    ...old,
    fairness: people.map((p) => {
      const essential = acts.filter((a) => votes.some((v) => v.activity_id === a.id && v.participant_id === p.id && v.priority === "essential"));
      return { name: p.display_name, essential: essential.length, retained: essential.filter((a) => placed.has(a.id)).length };
    }),
    unplaced: acts.filter((a) => !placed.has(a.id)).map((a) => before.get(a.name) ?? { name: a.name, reason: "Retirée du programme à la main.", alternative: null }),
    edited: true,
  };
}

// Les jours sont rangés par date, les éléments par créneau (l'ordre dans un créneau est conservé).
export function toSaveDays(days: EditDay[]) {
  return [...days].sort((a, b) => a.date.localeCompare(b.date)).map((d) => ({
    date: d.date, city: d.city?.trim() || null, notes: d.notes,
    items: [...d.items].sort((a, b) => SLOT_ORDER.indexOf(a.slot) - SLOT_ORDER.indexOf(b.slot)).map((i) => ({
      slot: i.slot, activity_id: i.activity_id, title: i.title.trim(), duration_min: i.duration_min,
      duration_source: i.duration_source, budget_eur: i.budget_eur, notes: i.notes?.trim() || null,
    })),
  }));
}

// Enregistre les modifications comme NOUVELLE version « Modification manuelle » : l'historique reste intact.
export async function saveManualItinerary(tripId: string, days: EditDay[], oldSummary: Summary) {
  const sb = supabase();
  const [p, a, v] = await Promise.all([
    sb.from("participants").select("id,display_name").eq("trip_id", tripId),
    sb.from("activities").select("id,name").eq("trip_id", tripId),
    sb.from("votes").select("activity_id,participant_id,priority").eq("trip_id", tripId),
  ]);
  const err = p.error ?? a.error ?? v.error;
  if (err) throw err;
  const { data, error } = await sb.rpc("save_itinerary", {
    p_trip_id: tripId, p_label: "Modification manuelle", p_source: "manual",
    p_summary: summaryAfterEdit(oldSummary, p.data ?? [], a.data ?? [], v.data ?? [], days), p_days: toSaveDays(days),
  });
  if (error) throw error;
  return data as string;
}

// Modifie la DERNIÈRE version, relue juste avant : ce qu'un autre participant vient d'enregistrer n'est pas perdu.
// `change` reçoit les jours et renvoie les jours modifiés ; s'il renvoie null, rien n'est enregistré et le programme a changé entre-temps.
export async function editLatestItinerary(tripId: string, change: (days: EditDay[]) => EditDay[] | null): Promise<string> {
  const sb = supabase();
  const ver = await sb.from("itinerary_versions").select("id,summary").eq("trip_id", tripId).order("version_no", { ascending: false }).limit(1).maybeSingle();
  if (ver.error) throw ver.error;
  if (!ver.data) throw new Error("Il n'y a pas encore de programme : génère-le d'abord.");
  type Day = { id: string; day_date: string; city: string | null; notes: string | null };
  type Item = Omit<EditItem, "key"> & { id: string; day_id: string };
  const c = await fetchVersionContent<Day, Item>(sb, ver.data.id, "id,day_date,city,notes", "*");
  if (c.error) throw c.error;
  const days = change(c.days.map((d) => ({
    id: d.id, date: d.day_date, city: d.city, notes: d.notes,
    items: c.items.filter((i) => i.day_id === d.id).map((i) => ({
      key: i.id, activity_id: i.activity_id, slot: i.slot, title: i.title, duration_min: i.duration_min,
      duration_source: i.duration_source, budget_eur: i.budget_eur, notes: i.notes,
    })),
  })));
  if (!days) throw new Error("Le programme vient d'être modifié par quelqu'un d'autre. Regarde la nouvelle version, puis recommence.");
  return saveManualItinerary(tripId, days, (ver.data.summary ?? {}) as Summary);
}
