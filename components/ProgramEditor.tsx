"use client";
import { useEffect, useState } from "react";
import { supabase, friendlyError, button } from "@/lib/supabase";
import { datesBetween, saveManualItinerary, SLOT_ORDER, type EditDay, type EditItem } from "@/lib/itinerary";

const SLOTS: [string, string][] = [["matin", "Matin"], ["midi", "Midi"], ["apres_midi", "Après-midi"], ["soir", "Soirée"]];
type SrcDay = { id: string; day_date: string; city: string | null; notes: string | null };
type SrcItem = {
  id: string; day_id: string; activity_id: string | null; slot: string; title: string; duration_min: number | null;
  duration_source: string; budget_eur: number | null; notes: string | null;
};
type Act = { id: string; name: string; duration_min: number | null; budget_eur: number | null };
const small = "rounded-lg border border-[#ead8d3] bg-white px-2 py-1.5 text-sm";
const dayLabel = (iso: string) => new Date(iso + "T00:00:00").toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "short" });

// Ajout d'une envie pas encore placée, ou d'un moment libre (repas, transport, repos) à une journée.
function AddRow({ unplaced, onAdd }: { unplaced: Act[]; onAdd: (item: Omit<EditItem, "key">) => void }) {
  const [choice, setChoice] = useState("");
  const [title, setTitle] = useState("");
  const [slot, setSlot] = useState("apres_midi");
  const free = choice === "free";
  function add() {
    if (free) {
      if (!title.trim()) return;
      onAdd({ activity_id: null, slot, title: title.trim().slice(0, 200), duration_min: null, duration_source: "estimated", budget_eur: null, notes: null });
    } else {
      const a = unplaced.find((x) => x.id === choice);
      if (!a) return;
      onAdd({ activity_id: a.id, slot, title: a.name, duration_min: a.duration_min, duration_source: a.duration_min ? "user" : "estimated", budget_eur: a.budget_eur, notes: null });
    }
    setChoice("");
    setTitle("");
  }
  return (
    <div className="pe-row flex flex-wrap items-center gap-2 border-t border-dashed border-stone-300 pt-3">
      <select value={choice} onChange={(e) => setChoice(e.target.value)} className={small} aria-label="Ajouter à cette journée">
        <option value="">Ajouter à cette journée…</option>
        {unplaced.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
        <option value="free">Moment libre, repas, transport…</option>
      </select>
      {free && <input value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} placeholder="Intitulé" aria-label="Intitulé" className={small + " pe-grow min-w-0"} />}
      {choice && (
        <>
          <select value={slot} onChange={(e) => setSlot(e.target.value)} className={small} aria-label="Créneau">
            {SLOTS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
          <button type="button" onClick={add} className="rounded-full bg-[#ffd0db] px-4 py-1.5 text-sm font-bold text-[#7b2742]">Ajouter</button>
        </>
      )}
    </div>
  );
}

export default function ProgramEditor(props: {
  tripId: string; days: SrcDay[]; items: SrcItem[]; summary: Record<string, unknown>;
  tripStart?: string | null; tripEnd?: string | null;
  latestVersionId: string; onSaved: (versionId: string) => void; onCancel: () => void;
}) {
  const { tripId, summary, latestVersionId, onSaved, onCancel } = props;
  const [tripDates] = useState(() => datesBetween(props.tripStart, props.tripEnd));
  // Les dates du voyage absentes du programme (voyage rallongé) sont proposées comme journées libres, donc modifiables.
  const [draft, setDraft] = useState<EditDay[]>(() => [...props.days.map((d) => ({
    id: d.id, date: d.day_date, city: d.city, notes: d.notes,
    items: props.items.filter((i) => i.day_id === d.id)
      .sort((a, b) => SLOT_ORDER.indexOf(a.slot) - SLOT_ORDER.indexOf(b.slot))
      .map((i) => ({ key: i.id, activity_id: i.activity_id, slot: i.slot, title: i.title, duration_min: i.duration_min, duration_source: i.duration_source, budget_eur: i.budget_eur, notes: i.notes })),
  })), ...tripDates.filter((date) => !props.days.some((d) => d.day_date === date)).map((date) => ({ id: date, date, city: null, notes: null, items: [] }))]
    .sort((a, b) => a.date.localeCompare(b.date)));
  const [acts, setActs] = useState<Act[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    supabase().from("activities").select("id,name,duration_min,budget_eur").eq("trip_id", tripId).order("created_at")
      .then(({ data, error: e }) => { if (e) setError(friendlyError(e.message)); else setActs(data ?? []); });
  }, [tripId]);

  const placed = new Set(draft.flatMap((d) => d.items.map((i) => i.activity_id)).filter(Boolean));
  const unplaced = acts.filter((a) => !placed.has(a.id));

  const patchItem = (dayId: string, key: string, patch: Partial<EditItem>) =>
    setDraft((cur) => cur.map((d) => d.id !== dayId ? d : { ...d, items: d.items.map((i) => i.key === key ? { ...i, ...patch } : i) }));
  const removeItem = (dayId: string, key: string) =>
    setDraft((cur) => cur.map((d) => d.id !== dayId ? d : { ...d, items: d.items.filter((i) => i.key !== key) }));
  const moveItem = (fromId: string, key: string, toId: string) =>
    setDraft((cur) => {
      const item = cur.find((d) => d.id === fromId)?.items.find((i) => i.key === key);
      if (!item || fromId === toId) return cur;
      return cur.map((d) => d.id === fromId ? { ...d, items: d.items.filter((i) => i.key !== key) } : d.id === toId ? { ...d, items: [...d.items, item] } : d);
    });
  const addItem = (dayId: string, item: Omit<EditItem, "key">) =>
    setDraft((cur) => cur.map((d) => d.id !== dayId ? d : { ...d, items: [...d.items, { ...item, key: crypto.randomUUID() }] }));

  async function save() {
    setBusy(true);
    setError("");
    try {
      // Si quelqu'un a enregistré une version entre-temps, la nôtre devient la plus récente : on le dit avant d'écraser.
      const { data: latest } = await supabase().from("itinerary_versions").select("id").eq("trip_id", tripId).order("version_no", { ascending: false }).limit(1).maybeSingle();
      if (latest && latest.id !== latestVersionId && !confirm("Le programme a été modifié par quelqu'un d'autre pendant ta modification. Ta version deviendra la plus récente (l'autre reste dans l'historique). Continuer ?")) {
        setBusy(false);
        return;
      }
      // Une journée vidée et hors des dates du voyage n'a plus lieu d'être.
      const kept = draft.filter((d) => d.items.length > 0 || tripDates.length === 0 || tripDates.includes(d.date));
      onSaved(await saveManualItinerary(tripId, kept, summary));
    } catch (e) {
      setError(friendlyError((e as Error).message));
      setBusy(false);
    }
  }

  return (
    <section className="trip-panel space-y-4 p-4 sm:p-5">
      <p className="text-sm text-stone-700">
        Mode modification : change le créneau ou le jour d&apos;une étape, retire-la, ajoute une envie ou un moment libre. L&apos;enregistrement crée
        une nouvelle version (« Modification manuelle ») : l&apos;ancienne reste dans l&apos;historique.
      </p>
      {draft.map((d, n) => (
        <div key={d.id} className="trip-card space-y-3 p-4">
          <header className="pe-row flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-lg first-letter:uppercase">Jour {n + 1} · {dayLabel(d.date)}</h3>
            <input value={d.city ?? ""} maxLength={80} placeholder="Ville" aria-label={`Ville du jour ${n + 1}`} className={small}
              onChange={(e) => setDraft((cur) => cur.map((x) => x.id === d.id ? { ...x, city: e.target.value } : x))} />
          </header>
          {d.items.length === 0 && <p className="text-sm text-stone-500">Journée libre : ajoute une envie ou un moment ci-dessous.</p>}
          {d.items.map((i) => (
            <div key={i.key} className="space-y-2 rounded-xl border border-[#ead8d3] bg-white/70 p-3">
              {i.activity_id
                ? <p className="font-medium">{i.title}</p>
                : <input value={i.title} maxLength={200} aria-label="Intitulé" className={small + " w-full font-medium"} onChange={(e) => patchItem(d.id, i.key, { title: e.target.value })} />}
              <div className="pe-row flex flex-wrap items-center gap-2">
                <select value={i.slot} onChange={(e) => patchItem(d.id, i.key, { slot: e.target.value })} className={small} aria-label="Créneau">
                  {SLOTS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                </select>
                <select value={d.id} onChange={(e) => moveItem(d.id, i.key, e.target.value)} className={small} aria-label="Jour">
                  {draft.map((x, m) => <option key={x.id} value={x.id}>Jour {m + 1} · {dayLabel(x.date)}</option>)}
                </select>
                <button type="button" onClick={() => removeItem(d.id, i.key)} className="text-sm text-red-700 underline">Retirer</button>
              </div>
              <input value={i.notes ?? ""} maxLength={300} placeholder="Note (optionnelle)" aria-label="Note" className={small + " w-full"} onChange={(e) => patchItem(d.id, i.key, { notes: e.target.value })} />
            </div>
          ))}
          <AddRow unplaced={unplaced} onAdd={(item) => addItem(d.id, item)} />
        </div>
      ))}
      {unplaced.length > 0 && <p className="text-sm text-stone-600">Pas encore placées : {unplaced.map((a) => a.name).join(", ")}.</p>}
      {error && <p role="alert" className="text-red-700">{error}</p>}
      <div className="flex flex-wrap gap-3">
        <button type="button" disabled={busy} onClick={save} className={button}>{busy ? "Enregistrement…" : "Enregistrer"}</button>
        <button type="button" disabled={busy} onClick={onCancel} className="rounded-full border border-[#ead8d3] px-6 py-2.5 font-bold text-stone-700">Annuler</button>
      </div>
    </section>
  );
}
