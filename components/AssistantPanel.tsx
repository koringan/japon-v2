"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { supabase, ensureSession, friendlyError, input, button } from "@/lib/supabase";
import { apiPost } from "@/lib/api";
import { geocodeActivity } from "@/lib/geocode";
import Image from "next/image";
import Kirby from "@/components/Kirby";
import { CATEGORIES, PRIORITIES, label } from "@/lib/activities";

type Person = { id: string; display_name: string; color: string };
type Entry = { id: string; participant_id: string; request: { message?: string }; response: { reply?: string } };
type Sug = {
  name: string; description: string | null; city: string | null; place: string | null;
  category: string | null; duration_min: number | null; budget_eur: number | null; priority?: string;
};
type Proposal = {
  summary: string; days: unknown; removed: { name: string; status: string }[]; moved: { name: string }[]; versionSummary: unknown;
};

const queryOf = (s: Sug) => [s.place || s.name, s.city].filter(Boolean).join(", ");

// Une seule zone de saisie : un lien seul pré-remplit une envie ; un texte va à l'IA, qui ajoute directement
// les lieux cités, propose des idées, répond aux questions ou modifie le programme.
export default function AssistantPanel(props: { tripId: string; onDraft: (d: Record<string, unknown>, note: string) => void; onChanged: () => void; initialText?: string }) {
  const { tripId, onDraft, onChanged } = props;
  const [people, setPeople] = useState<Person[]>([]);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [text, setText] = useState(props.initialText ?? "");
  const [reply, setReply] = useState("");
  const [suggestions, setSuggestions] = useState<Sug[]>([]);
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);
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


  async function send(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const message = text.trim();
    // La touche Entrée passe outre le bouton désactivé : sans ce test, un double envoi consommait deux requêtes du quota.
    if (!message || busy) return;
    setBusy(true);
    setError("");
    setNote("");
    setReply("");
    setSuggestions([]);
    setProposal(null);
    try {
      if (/^https?:\/\/\S+$/i.test(message)) {
        setStatus("Lecture de la page…");
        const out = await apiPost<{ draft: Record<string, unknown>; note: string | null }>(tripId, "import", { url: message });
        onDraft(out.draft, out.note ? `Proposé par l'IA, à vérifier : ${out.note}` : "Proposé par l'IA à partir de la page : vérifie les champs avant d'ajouter.");
      } else {
        setStatus("L'IA réfléchit…");
        const out = await apiPost<{ reply: string; to_add?: Sug[]; suggestions?: Sug[]; proposal?: Proposal | null }>(tripId, "assistant", { message });
        setReply(out.reply);
        // Mode ASK : même les lieux explicitement demandés restent en attente de validation.
        const toAdd: Sug[] = out.to_add ?? [];
        const ideas: Sug[] = out.suggestions ?? [];
        setSuggestions([...toAdd, ...ideas]);
        setProposal(out.proposal ?? null);
        void load();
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
    if (adding) return; // un double clic ajoutait l'envie deux fois
    setAdding(true);
    setError("");
    try {
      const id = await insert(s, s.priority ?? "high");
      geocodeActivity(tripId, id, queryOf(s)).catch(() => false);
      setSuggestions((l) => l.filter((_, n) => n !== i));
      setNote(`« ${s.name} » ajoutée avec la priorité « ${label(PRIORITIES, s.priority ?? "high")} » : tu peux la changer dans la liste.`);
      onChanged();
    } catch (err) {
      setError(friendlyError((err as Error).message));
    }
    setAdding(false);
  }

  async function apply() {
    if (!proposal) return;
    setBusy(true);
    setError("");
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
    <section className="scrapbook-assistant card space-y-3 border border-stone-300 p-4 sm:p-5">
      <div className="keep-row mb-1 flex items-center gap-2">
        <Kirby outfit="assistant" className="w-12 shrink-0" />
        <div>
          <p className="font-serif font-semibold">Kirby, ton compagnon de voyage</p>
          <p className="text-xs text-stone-500">Des idées, des conseils et des propositions à valider ensemble.</p>
        </div>
      </div>
      <form onSubmit={send} className="space-y-2">
        <label htmlFor="ia" className="font-medium">Dis-moi ce que tu as en tête</label>
        <textarea id="ia" rows={2} maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} className={input}
          placeholder="Colle un lien, ou écris ce que tu veux faire (ex. « Je veux faire le village de Shirakawa-go et Universal Studios Japan »)"
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); e.currentTarget.form?.requestSubmit(); } }} />
        <div className="flex flex-wrap items-center gap-3">
          <button disabled={busy} aria-busy={busy} data-busy={busy} className="kirby-action kirby-send">
            {!busy && (
              <span className="kirby-runner" aria-hidden="true">
                <span className="kirby-runner-shadow" />
                <Kirby mood="happy" outfit="traveler" className="kirby-runner-img w-8" />
              </span>
            )}
            {busy ? (
              <span>Kirby réfléchit<span className="kirby-dots" aria-hidden="true"><i /><i /><i /></span></span>
            ) : "Envoyer"}
          </button>
          {busy ? (
            <div className="kirby-lane" aria-hidden="true">
              <span className="kirby-lane-ground" />
              <span className="kirby-lane-petal kirby-lane-petal-1" />
              <span className="kirby-lane-petal kirby-lane-petal-2" />
              <span className="kirby-lane-petal kirby-lane-petal-3" />
              <span className="kirby-lane-walker">
                <span className="kirby-lane-dust" />
                <span className="kirby-lane-shadow" />
                <span className="kirby-lane-bob">
                  <Image src="/home/kirby/walk-strip.webp" alt="" width={984} height={225} unoptimized className="kirby-lane-strip" />
                </span>
              </span>
            </div>
          ) : (
            <span className="text-xs text-stone-500">Rien n&apos;est ajouté ni modifié sans ton accord.</span>
          )}
        </div>
        {busy && status && <p className="text-sm text-stone-500">{status}</p>}
      </form>

      {reply && <p role="status" className="whitespace-pre-wrap rounded-md bg-stone-100 p-3 text-sm">{reply}</p>}

      {suggestions.map((s, i) => (
        <div key={i} className="japan-panel space-y-2 p-3 text-sm">
          <p className="font-medium">{s.name}</p>
          <p className="text-stone-500">
            {[s.category && label(CATEGORIES, s.category), s.city, s.duration_min && `${s.duration_min} min`, s.budget_eur != null && `${s.budget_eur} €/pers.`].filter(Boolean).join(" · ")}
          </p>
          {s.description && <p>{s.description}</p>}
          <div className="flex gap-4 pt-1">
            <button className="kirby-action" disabled={adding} onClick={() => addSuggestion(i)}>
              <Kirby outfit="add" className="w-8" /> Ajouter à nos envies
            </button>
            <button className="underline" onClick={() => onDraft(s, "Suggestion de l'IA : vérifie les champs avant d'ajouter.")}>Modifier avant d&apos;ajouter</button>
          </div>
        </div>
      ))}
      {suggestions.length > 0 && <p className="text-xs text-stone-500">Choisis les idées qui vous intéressent : elles ne seront ajoutées qu&apos;après ton clic. Vérifie les détails avant validation.</p>}

      {proposal && (
        <div className="japan-panel space-y-2 p-3 text-sm">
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
