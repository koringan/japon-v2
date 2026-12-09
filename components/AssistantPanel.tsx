"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { supabase, ensureSession, friendlyError, input, button } from "@/lib/supabase";
import { geocodeActivity, sleep } from "@/lib/geocode";
import { CATEGORIES, label } from "@/lib/activities";

type Person = { id: string; display_name: string; color: string };
type Entry = { id: string; participant_id: string; request: { message?: string }; response: { reply?: string } };
type Sug = {
  name: string; description: string | null; city: string | null; place: string | null;
  category: string | null; duration_min: number | null; budget_eur: number | null; priority?: string;
};
type Proposal = {
  summary: string; days: unknown; removed: { name: string; status: string }[]; moved: { name: string }[]; versionSummary: unknown;
};

async function post(tripId: string, path: string, body: unknown) {
  const { data } = await supabase().auth.getSession();
  const res = await fetch(`/api/trips/${tripId}/${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session?.access_token}` },
    body: JSON.stringify(body),
  });
  const out = await res.json();
  if (!res.ok) throw new Error(out.error ?? "Erreur");
  return out;
}

const queryOf = (s: Sug) => [s.place || s.name, s.city].filter(Boolean).join(", ");

// Une seule zone de saisie : un lien seul pré-remplit une envie ; un texte va à l'IA, qui ajoute directement
// les lieux cités, propose des idées, répond aux questions ou modifie le programme.
export default function AssistantPanel(props: { tripId: string; onDraft: (d: Record<string, unknown>, note: string) => void; onChanged: () => void }) {
  const { tripId, onDraft, onChanged } = props;
  const [people, setPeople] = useState<Person[]>([]);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [text, setText] = useState("");
  const [reply, setReply] = useState("");
  const [suggestions, setSuggestions] = useState<Sug[]>([]);
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const sb = supabase();
    const [p, h] = await Promise.all([
      sb.from("participants").select("id,display_name,color").eq("trip_id", tripId),
      sb.from("ai_history").select("id,participant_id,request,response").eq("trip_id", tripId).eq("kind", "assistant")
        .order("created_at", { ascending: false }).limit(30),
    ]);
    setPeople(p.data ?? []);
    setEntries((h.data ?? []).reverse());
  }, [tripId]);

  useEffect(() => {
    ensureSession().then(load).catch((e) => setError(friendlyError(e.message)));
  }, [load]);

  async function insert(s: Sug, priority: string) {
    const { data, error } = await supabase().rpc("add_activity", {
      p_trip_id: tripId, p_name: s.name, p_description: s.description, p_city: s.city, p_place: s.place,
      p_category: s.category ?? "culture", p_duration_min: s.duration_min, p_budget_eur: s.budget_eur, p_url: null, p_priority: priority,
    });
    if (error) throw error;
    return data as string;
  }

  async function applyProposal(p: Proposal) {
    const { error } = await supabase().rpc("save_itinerary", {
      p_trip_id: tripId, p_label: `Assistant : ${p.summary}`.slice(0, 120), p_source: "ai", p_summary: p.versionSummary, p_days: p.days,
    });
    if (error) throw error;
  }

  // Ajout direct des lieux cités, géolocalisation, puis mise à jour du programme s'il existe.
  // Le programme n'est modifié automatiquement que s'il ne fait que s'enrichir (rien de retiré ni déplacé).
  async function addAndPlace(list: Sug[], skipped: string[], hasProgram: boolean) {
    const added: string[] = [];
    for (let n = 0; n < list.length; n++) {
      const s = list[n];
      setStatus(`Ajout de « ${s.name} »…`);
      const id = await insert(s, ["essential", "high", "optional"].includes(s.priority ?? "") ? (s.priority as string) : "high");
      added.push(s.name);
      setStatus(`Géolocalisation de « ${s.name} »…`);
      await geocodeActivity(tripId, id, queryOf(s)).catch(() => false);
      if (n < list.length - 1) await sleep(1100);
    }
    onChanged();
    let msg = added.length ? `Ajoutées aux envies : ${added.join(", ")}.` : "";
    if (skipped.length) msg += ` Déjà présentes : ${skipped.join(", ")}.`;
    if (!added.length) return setNote(msg);
    if (!hasProgram) return setNote(msg + " Génère ensuite le programme dans l'onglet Programme.");
    setStatus("Mise à jour du programme…");
    const out2 = await post(tripId, "assistant", { message: `Place dans le programme les envies que je viens d'ajouter : ${added.join(", ")}.` });
    setReply((r) => (r ? r + "\n\n" : "") + out2.reply);
    const p: Proposal | null = out2.proposal ?? null;
    if (!p) return setNote(msg + " Le programme n'a pas pu être mis à jour : demande-le dans la zone ci-dessus.");
    if (p.removed.length === 0 && p.moved.length === 0) {
      await applyProposal(p);
      setNote(msg + " Programme mis à jour (nouvelle version, l'ancienne reste restaurable).");
    } else {
      setProposal(p);
      setNote(msg + " Le placement dans le programme demande ta confirmation, voir ci-dessous.");
    }
  }

  async function send(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const message = text.trim();
    if (!message) return;
    setBusy(true);
    setError("");
    setNote("");
    setReply("");
    setSuggestions([]);
    setProposal(null);
    try {
      if (/^https?:\/\/\S+$/i.test(message)) {
        setStatus("Lecture de la page…");
        const out = await post(tripId, "import", { url: message });
        onDraft(out.draft, out.note ? `Proposé par l'IA, à vérifier : ${out.note}` : "Proposé par l'IA à partir de la page : vérifie les champs avant d'ajouter.");
      } else {
        setStatus("L'IA réfléchit…");
        const out = await post(tripId, "assistant", { message });
        setReply(out.reply);
        setSuggestions(out.suggestions ?? []);
        const toAdd: Sug[] = out.to_add ?? [];
        if (toAdd.length > 0 || (out.skipped ?? []).length > 0) await addAndPlace(toAdd, out.skipped ?? [], !!out.has_program);
        else setProposal(out.proposal ?? null);
        await load();
      }
      setText("");
    } catch (err) {
      setError(friendlyError((err as Error).message));
    }
    setStatus("");
    setBusy(false);
  }

  async function addSuggestion(i: number) {
    const s = suggestions[i];
    try {
      const id = await insert(s, "high");
      geocodeActivity(tripId, id, queryOf(s)).catch(() => false);
      setSuggestions((l) => l.filter((_, n) => n !== i));
      setNote(`« ${s.name} » ajoutée avec la priorité « Très intéressant » : tu peux la changer dans la liste.`);
      onChanged();
    } catch (err) {
      setError(friendlyError((err as Error).message));
    }
  }

  async function apply() {
    if (!proposal) return;
    setBusy(true);
    try {
      await applyProposal(proposal);
      setProposal(null);
      setNote("Nouvelle version du programme enregistrée. L'ancienne reste consultable.");
    } catch (err) {
      setError(friendlyError((err as Error).message));
    }
    setBusy(false);
  }

  const who = (pid: string) => people.find((p) => p.id === pid);
  const locked = proposal?.removed.filter((r) => r.status === "confirmed" || r.status === "booked") ?? [];

  return (
    <section className="card space-y-3 border border-stone-300 p-4">
      <form onSubmit={send} className="space-y-2">
        <label htmlFor="ia" className="font-medium">Proposer une envie</label>
        <textarea id="ia" rows={2} maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} className={input}
          placeholder="Colle un lien, ou écris ce que tu veux faire (ex. « Je veux faire le village de Shirakawa-go et Universal Studios Japan »)"
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); e.currentTarget.form?.requestSubmit(); } }} />
        <div className="flex flex-wrap items-center gap-3">
          <button disabled={busy} className={button}>{busy ? "En cours…" : "Envoyer"}</button>
          <span className="text-xs text-stone-500">Les lieux cités sont ajoutés aux envies et placés dans le programme s&apos;il existe. Un lien seul pré-remplit une envie.</span>
        </div>
        {busy && status && <p className="text-sm text-stone-500">{status}</p>}
      </form>

      {reply && <p className="whitespace-pre-wrap rounded-md bg-stone-100 p-3 text-sm">{reply}</p>}

      {suggestions.map((s, i) => (
        <div key={i} className="space-y-1 rounded-md border border-stone-300 bg-white p-3 text-sm">
          <p className="font-medium">{s.name}</p>
          <p className="text-stone-500">
            {[s.category && label(CATEGORIES, s.category), s.city, s.duration_min && `${s.duration_min} min`, s.budget_eur != null && `${s.budget_eur} €/pers.`].filter(Boolean).join(" · ")}
          </p>
          {s.description && <p>{s.description}</p>}
          <div className="flex gap-4 pt-1">
            <button className={button} onClick={() => addSuggestion(i)}>Ajouter à nos envies</button>
            <button className="underline" onClick={() => onDraft(s, "Suggestion de l'IA : vérifie les champs avant d'ajouter.")}>Modifier avant d&apos;ajouter</button>
          </div>
        </div>
      ))}
      {suggestions.length > 0 && <p className="text-xs text-stone-500">Suggestions de l&apos;IA : vérifie-les, elle peut se tromper sur un lieu ou un détail.</p>}

      {proposal && (
        <div className="space-y-2 rounded-md border border-red-800 p-3 text-sm">
          <h2 className="font-medium">Modification du programme proposée : {proposal.summary}</h2>
          {proposal.removed.length > 0 && <p>Activités retirées du programme : {proposal.removed.map((r) => r.name).join(", ")}. Elles restent dans les envies.</p>}
          {proposal.moved.length > 0 && <p>Activités déplacées : {proposal.moved.map((r) => r.name).join(", ")}.</p>}
          {proposal.removed.length === 0 && proposal.moved.length === 0 && <p>Aucune activité retirée ni déplacée.</p>}
          {locked.length > 0 && (
            <p role="alert" className="text-red-700">Attention : retire des activités confirmées ou réservées ({locked.map((r) => r.name).join(", ")}).</p>
          )}
          <div className="flex gap-4">
            <button disabled={busy} className={button} onClick={apply}>Appliquer (nouvelle version)</button>
            <button className="underline" onClick={() => setProposal(null)}>Ignorer</button>
          </div>
        </div>
      )}

      {note && <p className="text-sm">{note} <Link href={`/trip/${tripId}/programme`} className="underline">Voir le programme</Link></p>}
      {error && <p role="alert" className="text-red-700">{error}</p>}

      {entries.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer">Historique des échanges ({entries.length})</summary>
          <div className="mt-2 space-y-2">
            {entries.map((en) => (
              <div key={en.id} className="space-y-1">
                <p className="flex items-center gap-2">
                  <span className="h-2 w-2 rounded-full" style={{ background: who(en.participant_id)?.color }} />
                  <strong>{who(en.participant_id)?.display_name ?? "?"}</strong> : {en.request?.message}
                </p>
                <p className="whitespace-pre-wrap rounded-md bg-stone-100 p-2">{en.response?.reply}</p>
              </div>
            ))}
          </div>
        </details>
      )}
    </section>
  );
}
