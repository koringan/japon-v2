"use client";
import { Suspense, useCallback, useEffect, useState } from "react";
import { useParams, useSearchParams } from "next/navigation";
import Link from "next/link";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { supabase, ensureSession, friendlyError, input, button } from "@/lib/supabase";
import { CATEGORIES, PRIORITIES, STATUSES, label } from "@/lib/activities";
import Kirby from "@/components/Kirby";
import PlaceThumbnail from "@/components/PlaceThumbnail";
import AssistantPanel from "@/components/AssistantPanel";
import Nearby from "@/components/Nearby";
import PageHero from "@/components/PageHero";
import PageFooterArt from "@/components/PageFooterArt";
import { mapsSearchUrl } from "@/lib/maps";

type Person = { id: string; user_id: string; display_name: string; color: string; role: string };
type Activity = {
  id: string; author_id: string; name: string; description: string | null; city: string | null; place: string | null;
  category: string; duration_min: number | null; budget_eur: number | null; url: string | null; status: string;
};
type Vote = { activity_id: string; participant_id: string; priority: string };
type Comment = { id: string; activity_id: string; author_id: string; body: string; created_at: string };

function ActivityForm(props: { tripId: string; initial?: Activity; draft?: Partial<Activity>; onDone: () => void; onError: (m: string) => void }) {
  const { tripId, initial, draft, onDone, onError } = props;
  const src = initial ?? draft;
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    const num = (k: string) => (f.get(k) ? Number(f.get(k)) : null);
    const v = {
      name: f.get("name"), description: f.get("description") || null, city: f.get("city") || null,
      place: f.get("place") || null, category: f.get("category"), duration_min: num("duration"),
      budget_eur: num("budget"), url: f.get("url") || null,
    };
    setBusy(true);
    const sb = supabase();
    const { error } = initial
      ? await sb.from("activities").update({ ...v, status: f.get("status") }).eq("id", initial.id)
      : await sb.rpc("add_activity", {
          p_trip_id: tripId, p_name: v.name, p_description: v.description, p_city: v.city, p_place: v.place,
          p_category: v.category, p_duration_min: v.duration_min, p_budget_eur: v.budget_eur, p_url: v.url,
          p_priority: f.get("priority"),
        });
    if (!error && initial && (v.name !== initial.name || v.place !== (initial.place || null) || v.city !== (initial.city || null))) {
      // Le lieu a changé : l'ancienne position estimée n'est plus la bonne. On la supprime pour qu'elle soit recalculée
      // (la carte géolocalise les envies sans position). Une position placée à la main est conservée.
      const stale = await sb.from("locations").delete().eq("activity_id", initial.id).neq("source", "manual");
      if (stale.error) console.warn("Ancienne position non supprimée :", stale.error.message);
    }
    setBusy(false);
    if (error) return onError(friendlyError(error.message));
    form.reset();
    onDone();
  }

  return (
    <form onSubmit={submit} className="japan-panel space-y-4 p-4 sm:p-6">
      <input name="name" required maxLength={120} defaultValue={src?.name} placeholder="Nom de l'activité" className={input} />
      <textarea name="description" defaultValue={src?.description ?? ""} placeholder="Description" className={input} />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <input name="city" defaultValue={src?.city ?? ""} placeholder="Ville" className={input} />
        <select name="category" defaultValue={src?.category ?? "culture"} className={input}>
          {CATEGORIES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
      </div>
      <input name="place" defaultValue={src?.place ?? ""} placeholder="Lieu ou adresse" className={input} />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <input name="duration" type="number" min={1} defaultValue={src?.duration_min ?? ""} placeholder="Durée (min)" className={input} />
        <input name="budget" type="number" min={0} step="0.01" defaultValue={src?.budget_eur ?? ""} placeholder="Budget (€/pers.)" className={input} />
      </div>
      <input name="url" type="url" defaultValue={src?.url ?? ""} placeholder="Lien internet (https://...)" className={input} />
      {initial ? (
        <select name="status" defaultValue={initial.status} className={input}>
          {STATUSES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
      ) : (
        <select name="priority" defaultValue="high" className={input} aria-label="Ma priorité">
          {PRIORITIES.map(([k, l]) => <option key={k} value={k}>Ma priorité : {l}</option>)}
        </select>
      )}
      <button disabled={busy} className={button}>{initial ? "Enregistrer" : "Ajouter l'envie"}</button>
    </form>
  );
}

function Envies() {
  const { id } = useParams<{ id: string }>();
  const params = useSearchParams();
  const ask = params.get("ask") ?? "";
  const [tab, setTab] = useState<"envies" | "proximite">(params.get("tab") === "proximite" ? "proximite" : "envies");
  const [people, setPeople] = useState<Person[]>([]);
  const [activities, setActivities] = useState<Activity[]>([]);
  const [votes, setVotes] = useState<Vote[]>([]);
  const [comments, setComments] = useState<Comment[]>([]);
  const [me, setMe] = useState("");
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState<Partial<Activity> | null>(null);
  const [draftKey, setDraftKey] = useState(0);
  const [importNote, setImportNote] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const sb = supabase();
    const [p, a, v, c] = await Promise.all([
      sb.from("participants").select("*").eq("trip_id", id).order("joined_at"),
      sb.from("activities").select("*").eq("trip_id", id).order("created_at", { ascending: false }),
      sb.from("votes").select("activity_id,participant_id,priority").eq("trip_id", id),
      sb.from("comments").select("*").eq("trip_id", id).order("created_at"),
    ]);
    const err = p.error ?? a.error ?? v.error ?? c.error;
    if (err) setError(friendlyError(err.message));
    setPeople(p.data ?? []);
    setActivities(a.data ?? []);
    setVotes(v.data ?? []);
    setComments(c.data ?? []);
  }, [id]);

  useEffect(() => {
    const sb = supabase();
    let channel: RealtimeChannel | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // Plusieurs événements d'affilée (l'assistant ajoute 5 envies) ne déclenchent qu'un seul rechargement.
    const reload = () => {
      clearTimeout(timer);
      timer = setTimeout(load, 400);
    };
    ensureSession()
      .then((s) => {
        setMe(s.user.id);
        load();
        channel = sb.channel(`envies-${id}`);
        for (const table of ["activities", "votes", "comments"]) {
          channel.on("postgres_changes", { event: "*", schema: "public", table, filter: `trip_id=eq.${id}` }, reload);
        }
        channel.subscribe();
      })
      .catch((e) => setError(friendlyError(e.message)));
    return () => {
      clearTimeout(timer);
      if (channel) sb.removeChannel(channel);
    };
  }, [id, load]);

  const mine = people.find((p) => p.user_id === me);
  const isOwner = mine?.role === "owner";
  const person = (pid: string) => people.find((p) => p.id === pid);

  async function vote(activityId: string, priority: string) {
    if (!mine) return;
    const { error } = await supabase().from("votes").upsert(
      { trip_id: id, activity_id: activityId, participant_id: mine.id, priority },
      { onConflict: "activity_id,participant_id" },
    );
    if (error) setError(friendlyError(error.message));
    else load();
  }
  async function comment(e: React.FormEvent<HTMLFormElement>, activityId: string) {
    e.preventDefault();
    const form = e.currentTarget;
    const body = String(new FormData(form).get("body") ?? "").trim();
    if (!body || !mine) return;
    const { error } = await supabase().from("comments").insert({ trip_id: id, activity_id: activityId, author_id: mine.id, body });
    if (error) return setError(friendlyError(error.message));
    form.reset();
    load();
  }
  function switchTab(next: "envies" | "proximite") {
    setTab(next);
    const url = new URL(window.location.href);
    if (next === "envies") url.searchParams.delete("tab"); else url.searchParams.set("tab", next);
    window.history.replaceState(null, "", url);
  }
  function openDraft(d: Record<string, unknown>, note: string) {
    setDraft(d as Partial<Activity>);
    setDraftKey((k) => k + 1);
    setAdding(true);
    setImportNote(note);
  }
  async function remove(a: Activity) {
    if (!confirm(`Supprimer définitivement « ${a.name} » pour tous les participants ? Les votes et commentaires associés seront également supprimés.`)) return;
    const { error } = await supabase().from("activities").delete().eq("id", a.id);
    if (error) setError(friendlyError(error.message));
    else load();
  }

  return (
    <>
    <PageHero title="Nos envies" subtitle={activities.length === 0 ? "Ajoutez la première idée du voyage !" : `${activities.length} idée${activities.length > 1 ? "s" : ""} à découvrir ensemble`} />
    <main className="scrapbook-page scrapbook-wishes mx-auto w-full max-w-7xl space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      <Link href={`/trip/${id}`} className="mk-back">← Retour au voyage</Link>
      <div role="tablist" aria-label="Mes envies ou lieux à proximité" className="mk-tabs">
        {([["envies", "Mes envies"], ["proximite", "À proximité"]] as const).map(([k, l]) => (
          <button key={k} role="tab" type="button" aria-selected={tab === k} onClick={() => switchTab(k)}>{l}</button>
        ))}
      </div>
      {tab === "proximite" && <Nearby tripId={id} />}
      {/* L'onglet des envies reste monté (masqué) : le brouillon et l'assistant ne sont pas perdus en changeant d'onglet. */}
      <div className={tab === "envies" ? "space-y-6" : "hidden"}>
      <AssistantPanel tripId={id} onDraft={openDraft} onChanged={load} initialText={ask} />
      {importNote && <p className="text-sm">{importNote}</p>}
      {adding ? (
        <ActivityForm key={draftKey} tripId={id} draft={draft ?? undefined} onError={setError}
          onDone={() => { setAdding(false); setDraft(null); setImportNote(""); load(); }} />
      ) : (
        <button className={button} onClick={() => setAdding(true)}>Ajouter une envie</button>
      )}
      {activities.length === 0 && !adding && (
        <div className="flex items-center gap-4">
          <Kirby mood="sleepy" className="float w-20 shrink-0" />
          <p className="opacity-80">Aucune envie pour l&apos;instant. Ajoute la première, Kirby attend.</p>
        </div>
      )}
      <div className="grid grid-cols-1 items-stretch gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {activities.map((a) => {
        const vs = votes.filter((v) => v.activity_id === a.id);
        const cs = comments.filter((c) => c.activity_id === a.id);
        const myVote = vs.find((v) => v.participant_id === mine?.id)?.priority;
        const author = person(a.author_id);
        return (
          <article key={a.id} className="group flex h-full flex-col space-y-3 rounded-2xl border border-stone-300/80 bg-white/80 p-4 shadow-sm transition-all duration-200 hover:-translate-y-1 hover:border-sakura-300 hover:shadow-lg sm:p-5">
            {editing === a.id ? (
              <ActivityForm tripId={id} initial={a} onError={setError} onDone={() => { setEditing(null); load(); }} />
            ) : (
              <>
                <div className="flex min-w-0 items-start gap-3">
                  <PlaceThumbnail name={a.name} place={a.place} city={a.city} category={a.category} size={104} tripId={id} activityId={a.id} />
                  <div className="min-w-0 flex-1">
                    <h2 className="break-words text-lg leading-snug">{a.name}</h2>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      <span className="chip chip-pink">{label(CATEGORIES, a.category)}</span>
                      {a.city && <span className="chip">{a.city}</span>}
                      {a.duration_min && <span className="chip">{a.duration_min} min</span>}
                      {a.budget_eur != null && <span className="chip">{a.budget_eur === 0 ? "Gratuit" : `${a.budget_eur} €/pers.`}</span>}
                    </div>
                  </div>
                  {a.status !== "proposed" && <span className="stamp">{label(STATUSES, a.status)}</span>}
                </div>
                {a.place && <p className="text-sm">{a.place}</p>}
                {a.description && <p className="text-sm">{a.description}</p>}
                <p className="flex gap-4 text-sm">
                  {a.url && /^https?:\/\//.test(a.url) && <a href={a.url} target="_blank" rel="noreferrer" className="underline">Lien</a>}
                  <a href={mapsSearchUrl({ name: a.name, place: a.place, city: a.city })} target="_blank" rel="noopener noreferrer" className="underline">Google Maps</a>
                </p>
                <p className="text-sm opacity-70">Proposée par {author?.display_name ?? "?"}</p>
                <div className="mt-auto flex flex-wrap gap-2 border-t border-stone-200 pt-3">
                  {PRIORITIES.map(([k, l]) => (
                    <button key={k} onClick={() => vote(a.id, k)} aria-pressed={myVote === k}
                      className={`rounded-full border px-3 py-1 text-sm font-medium ${myVote === k ? "border-red-800 bg-red-800 text-white" : "border-[#f3dad5] bg-white hover:bg-[#fff3f6]"}`}>
                      {l}
                    </button>
                  ))}
                </div>
                <div className="flex flex-wrap gap-x-4 text-sm">
                  {vs.map((v) => {
                    const p = person(v.participant_id);
                    return (
                      <span key={v.participant_id} className="flex items-center gap-1">
                        <span className="h-2 w-2 rounded-full" style={{ background: p?.color }} />
                        {p?.display_name} : {label(PRIORITIES, v.priority)}
                      </span>
                    );
                  })}
                </div>
                <details>
                  <summary className="cursor-pointer text-sm">Commentaires ({cs.length})</summary>
                  <div className="mt-2 space-y-2 text-sm">
                    {cs.map((c) => (
                      <p key={c.id}><strong>{person(c.author_id)?.display_name ?? "?"}</strong> : {c.body}</p>
                    ))}
                    <form onSubmit={(e) => comment(e, a.id)} className="flex flex-col gap-2 sm:flex-row">
                      <input name="body" required maxLength={1000} placeholder="Ton commentaire" className={input} />
                      <button className={button}>Envoyer</button>
                    </form>
                  </div>
                </details>
                {(a.author_id === mine?.id || isOwner) && (
                  <div className="flex gap-3 text-sm">
                    <button className="underline" onClick={() => setEditing(a.id)}>Modifier</button>
                    <button className="underline text-red-700" onClick={() => remove(a)}>Supprimer pour tout le monde</button>
                  </div>
                )}
              </>
            )}
          </article>
        );
      })}
      </div>
      </div>
      {error && <p role="alert" className="text-red-700">{error}</p>}
    </main>
    <PageFooterArt />
    </>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<main className="mx-auto max-w-2xl p-6">Chargement…</main>}>
      <Envies />
    </Suspense>
  );
}
