"use client";
import { Suspense, useCallback, useEffect, useState } from "react";
import { useParams, useSearchParams } from "next/navigation";
import Link from "next/link";
import { Ban, Heart, Meh, MessageCircle, ThumbsUp, type LucideIcon } from "lucide-react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { supabase, ensureSession, friendlyError, input, button } from "@/lib/supabase";
import { CATEGORIES, PRIORITIES, PRIORITY_WEIGHT, STATUSES, label } from "@/lib/activities";
import WishDialog from "@/components/WishDialog";
import ErrorToast from "@/components/ErrorToast";
import Kirby from "@/components/Kirby";
import PlaceThumbnail from "@/components/PlaceThumbnail";
import AssistantPanel from "@/components/AssistantPanel";
import NearbyInline from "@/components/NearbyInline";
import PageHero from "@/components/PageHero";
import PageFooterArt from "@/components/PageFooterArt";
import { mapsSearchUrl } from "@/lib/maps";
import { cacheGet, useCacheSnapshot } from "@/lib/pageCache";

type Person = { id: string; user_id: string; display_name: string; color: string; role: string };
type Activity = {
  id: string; author_id: string; name: string; description: string | null; city: string | null; place: string | null;
  category: string; duration_min: number | null; budget_eur: number | null; url: string | null; status: string;
};
type Vote = { activity_id: string; participant_id: string; priority: string };
type Comment = { id: string; activity_id: string; author_id: string; body: string; created_at: string };

function ActivityForm(props: { tripId: string; initial?: Activity; draft?: Partial<Activity>; onDone: () => void; onCancel: () => void; onError: (m: string) => void }) {
  const { tripId, initial, draft, onDone, onCancel, onError } = props;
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
      <input name="name" required maxLength={120} defaultValue={src?.name} placeholder="Nom de l'activité" aria-label="Nom de l'activité" className={input} />
      <textarea name="description" maxLength={2000} aria-label="Description" defaultValue={src?.description ?? ""} placeholder="Description" className={input} />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <input name="city" maxLength={80} aria-label="Ville" defaultValue={src?.city ?? ""} placeholder="Ville" className={input} />
        <select name="category" aria-label="Catégorie" defaultValue={src?.category ?? "culture"} className={input}>
          {CATEGORIES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
      </div>
      <input name="place" maxLength={200} aria-label="Lieu ou adresse" defaultValue={src?.place ?? ""} placeholder="Lieu ou adresse" className={input} />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <input name="duration" aria-label="Durée en minutes" type="number" min={1} defaultValue={src?.duration_min ?? ""} placeholder="Durée (min)" className={input} />
        <input name="budget" aria-label="Budget en euros par personne" type="number" min={0} max={99999} step="0.01" defaultValue={src?.budget_eur ?? ""} placeholder="Budget (€/pers.)" className={input} />
      </div>
      <input name="url" aria-label="Lien internet" type="url" defaultValue={src?.url ?? ""} placeholder="Lien internet (https://...)" className={input} />
      {initial ? (
        <select name="status" aria-label="Statut" defaultValue={initial.status} className={input}>
          {STATUSES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
      ) : (
        <select name="priority" defaultValue="high" className={input} aria-label="Ma priorité">
          {PRIORITIES.map(([k, l]) => <option key={k} value={k}>Ma priorité : {l}</option>)}
        </select>
      )}
      <div className="flex flex-wrap gap-3">
        <button disabled={busy} className={button}>{initial ? "Enregistrer" : "Ajouter l'envie"}</button>
        <button type="button" disabled={busy} onClick={onCancel} className="btn-ghost">Annuler</button>
      </div>
    </form>
  );
}

const VOTE_ICONS: Record<string, LucideIcon> = { essential: Heart, high: ThumbsUp, optional: Meh, no: Ban };

function Envies() {
  const { id } = useParams<{ id: string }>();
  const ask = useSearchParams().get("ask") ?? "";
  // Données déjà vues pendant la session : affichées tout de suite, puis rafraîchies par load().
  const [seen] = useState(() => cacheGet<{ people: Person[]; activities: Activity[]; votes: Vote[]; comments: Comment[] }>(`envies:${id}`));
  const [people, setPeople] = useState<Person[]>(seen?.people ?? []);
  const [activities, setActivities] = useState<Activity[]>(seen?.activities ?? []);
  const [votes, setVotes] = useState<Vote[]>(seen?.votes ?? []);
  const [comments, setComments] = useState<Comment[]>(seen?.comments ?? []);
  const [loaded, setLoaded] = useState(Boolean(seen));
  const [me, setMe] = useState("");
  const [adding, setAdding] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<Partial<Activity> | null>(null);
  const [draftKey, setDraftKey] = useState(0);
  const [importNote, setImportNote] = useState("");
  const [error, setError] = useState("");
  const [loadError, setLoadError] = useState("");
  const [find, setFind] = useState({ text: "", category: "", sort: "recent" });

  const load = useCallback(async () => {
    const sb = supabase();
    const [p, a, v, c] = await Promise.all([
      sb.from("participants").select("*").eq("trip_id", id).order("joined_at"),
      sb.from("activities").select("*").eq("trip_id", id).order("created_at", { ascending: false }),
      sb.from("votes").select("activity_id,participant_id,priority").eq("trip_id", id),
      sb.from("comments").select("*").eq("trip_id", id).order("created_at"),
    ]);
    const err = p.error ?? a.error ?? v.error ?? c.error;
    // Une coupure passagère ne doit pas vider la liste : on garde ce qui est affiché.
    if (err) return setLoadError(friendlyError(err.message));
    setLoadError("");
    setPeople(p.data ?? []);
    setActivities(a.data ?? []);
    setVotes(v.data ?? []);
    setComments(c.data ?? []);
    setLoaded(true);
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
        for (const table of ["participants", "activities", "votes", "comments"]) {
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

  useCacheSnapshot(`envies:${id}`, { people, activities, votes, comments }, loaded);

  const mine = people.find((p) => p.user_id === me);
  const isOwner = mine?.role === "owner";
  const person = (pid: string) => people.find((p) => p.id === pid);

  async function vote(activityId: string, priority: string) {
    if (!mine) return;
    // Affiché tout de suite ; load() remet l'état réel, que l'enregistrement ait réussi ou non.
    setVotes((cur) => [...cur.filter((v) => v.activity_id !== activityId || v.participant_id !== mine.id), { activity_id: activityId, participant_id: mine.id, priority }]);
    const { error } = await supabase().from("votes").upsert(
      { trip_id: id, activity_id: activityId, participant_id: mine.id, priority },
      { onConflict: "activity_id,participant_id" },
    );
    if (error) setError(friendlyError(error.message));
    load();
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

  // Recherche sans tenir compte des accents ni des majuscules (« senso » trouve « Sensō-ji »).
  const plain = (v: string) => v.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
  const wanted = plain(find.text.trim());
  const score = (aid: string) => votes.reduce((s, v) => (v.activity_id === aid ? s + (PRIORITY_WEIGHT[v.priority] ?? 0) : s), 0);
  const voted = (aid: string) => votes.some((v) => v.activity_id === aid && v.participant_id === mine?.id);
  const shown = activities.filter((a) => (!find.category || a.category === find.category)
    && (!wanted || plain([a.name, a.city, a.place].filter(Boolean).join(" ")).includes(wanted))
    && (find.sort !== "todo" || !voted(a.id)));
  if (find.sort === "votes") shown.sort((a, b) => score(b.id) - score(a.id));

  const opened = activities.find((a) => a.id === open);
  const openedVotes = votes.filter((v) => v.activity_id === open);
  const openedComments = comments.filter((c) => c.activity_id === open);
  function show(aid: string) { setEditing(false); setOpen(aid); }
  // Répété dans la fiche quand elle est ouverte : une fenêtre modale recouvre tout le reste de la page.
  const toast = <ErrorToast message={error || loadError} onClose={() => { setError(""); setLoadError(""); }} onRetry={!error && loadError ? load : undefined} />;

  return (
    <>
    <PageHero title="Nos envies" subtitle={!loaded ? undefined : activities.length === 0 ? "Ajoutez la première idée du voyage !" : `${activities.length} idée${activities.length > 1 ? "s" : ""} à découvrir ensemble`} />
    <main className="scrapbook-page scrapbook-wishes mx-auto w-full max-w-7xl space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      <Link href={`/trip/${id}`} className="mk-back">← Retour au voyage</Link>
      <AssistantPanel tripId={id} onDraft={openDraft} onChanged={load} initialText={ask} />
      {importNote && <p className="text-sm">{importNote}</p>}
      {adding ? (
        <ActivityForm key={draftKey} tripId={id} draft={draft ?? undefined} onError={setError}
          onCancel={() => { setAdding(false); setDraft(null); setImportNote(""); }}
          onDone={() => { setAdding(false); setDraft(null); setImportNote(""); load(); }} />
      ) : (
        <button className={button} onClick={() => setAdding(true)}>Ajouter une envie</button>
      )}
      {!loaded && !loadError && <p role="status">Chargement des envies…</p>}
      {loaded && activities.length === 0 && !adding && (
        <div className="flex items-center gap-4">
          <Kirby mood="sleepy" className="float w-20 shrink-0" />
          <p className="opacity-80">Aucune envie pour l&apos;instant. Ajoute la première, Kirby attend.</p>
        </div>
      )}
      {activities.length > 3 && (
        <div role="search" className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <input type="search" value={find.text} onChange={(e) => setFind({ ...find, text: e.target.value })} placeholder="Chercher un lieu, une ville…" aria-label="Chercher une envie" className={input} />
          <select value={find.category} onChange={(e) => setFind({ ...find, category: e.target.value })} aria-label="Filtrer par catégorie" className={input}>
            <option value="">Toutes les catégories</option>
            {CATEGORIES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
          <select value={find.sort} onChange={(e) => setFind({ ...find, sort: e.target.value })} aria-label="Trier les envies" className={input}>
            <option value="recent">Plus récentes d&apos;abord</option>
            <option value="votes">Préférées du groupe d&apos;abord</option>
            <option value="todo">Sans mon vote</option>
          </select>
        </div>
      )}
      {activities.length > 3 && shown.length === 0 && <p role="status">Aucune envie ne correspond à ces critères.</p>}
      <div className="grid grid-cols-1 items-stretch gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {shown.map((a) => {
        const vs = votes.filter((v) => v.activity_id === a.id);
        const n = comments.filter((c) => c.activity_id === a.id).length;
        const myVote = vs.find((v) => v.participant_id === mine?.id)?.priority;
        return (
          <article key={a.id} className="wish-card">
            <div className="wish-photo">
              <PlaceThumbnail name={a.name} place={a.place} city={a.city} category={a.category} fill tripId={id} activityId={a.id} />
              {a.status !== "proposed" && <span className="stamp">{label(STATUSES, a.status)}</span>}
            </div>
            <div className="wish-body">
              <h2><button type="button" onClick={() => show(a.id)} aria-haspopup="dialog">{a.name}</button></h2>
              <p className="wish-meta">{[a.city, label(CATEGORIES, a.category), a.budget_eur === 0 ? "Gratuit" : a.budget_eur != null && `${a.budget_eur} €`].filter(Boolean).join(" · ")}</p>
              <div className="wish-votes" role="group" aria-label={`Ton vote pour ${a.name}`}>
                {PRIORITIES.map(([k, l]) => {
                  const Icon = VOTE_ICONS[k];
                  return (
                    <button key={k} type="button" title={l} aria-label={l} aria-pressed={myVote === k} onClick={() => vote(a.id, k)}>
                      <Icon size={18} />
                    </button>
                  );
                })}
                <span>{myVote ? label(PRIORITIES, myVote) : "À toi de voter"}</span>
              </div>
              <div className="wish-foot">
                <span className="wish-voters">
                  {vs.map((v) => {
                    const p = person(v.participant_id);
                    const text = `${p?.display_name ?? "?"} : ${label(PRIORITIES, v.priority)}`;
                    return <span key={v.participant_id} role="img" aria-label={text} title={text} data-no={v.priority === "no"} style={{ background: p?.color }}>{(p?.display_name ?? "?").slice(0, 1).toUpperCase()}</span>;
                  })}
                </span>
                {n > 0 && <span className="wish-comments"><MessageCircle size={15} aria-hidden />{n} commentaire{n > 1 ? "s" : ""}</span>}
              </div>
            </div>
          </article>
        );
      })}
      </div>
      {opened && (
        <WishDialog key={opened.id} label={opened.name} onClose={() => setOpen(null)}>
          {toast}
          {editing ? (
            <ActivityForm tripId={id} initial={opened} onError={setError} onCancel={() => setEditing(false)} onDone={() => { setEditing(false); load(); }} />
          ) : (
            <>
              <div className="wish-photo">
                <PlaceThumbnail name={opened.name} place={opened.place} city={opened.city} category={opened.category} fill creditLink tripId={id} activityId={opened.id} />
                {opened.status !== "proposed" && <span className="stamp">{label(STATUSES, opened.status)}</span>}
              </div>
              <h2>{opened.name}</h2>
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="chip chip-pink">{label(CATEGORIES, opened.category)}</span>
                {opened.city && <span className="chip">{opened.city}</span>}
                {opened.duration_min && <span className="chip">{opened.duration_min} min</span>}
                {opened.budget_eur != null && <span className="chip">{opened.budget_eur === 0 ? "Gratuit" : `${opened.budget_eur} €/pers.`}</span>}
              </div>
              {opened.place && <p className="text-sm">{opened.place}</p>}
              {opened.description && <p>{opened.description}</p>}
              <p className="flex gap-4 text-sm">
                {opened.url && /^https?:\/\//.test(opened.url) && <a href={opened.url} target="_blank" rel="noreferrer" className="underline">Lien</a>}
                <a href={mapsSearchUrl({ name: opened.name, place: opened.place, city: opened.city })} target="_blank" rel="noopener noreferrer" className="underline">Google Maps</a>
              </p>
              <NearbyInline tripId={id} activity={{ id: opened.id, name: opened.name, place: opened.place, city: opened.city }} />
              <section className="space-y-2">
                <h3>Votes</h3>
                {openedVotes.length === 0 && <p className="text-sm">Personne n&apos;a encore voté.</p>}
                {openedVotes.map((v) => {
                  const p = person(v.participant_id);
                  return (
                    <p key={v.participant_id} className="flex items-center gap-2 text-sm">
                      <span className="h-2 w-2 rounded-full" style={{ background: p?.color }} />{p?.display_name} : {label(PRIORITIES, v.priority)}
                    </p>
                  );
                })}
              </section>
              <section className="space-y-2 text-sm">
                <h3>Commentaires ({openedComments.length})</h3>
                {openedComments.map((c) => <p key={c.id}><strong>{person(c.author_id)?.display_name ?? "?"}</strong> : {c.body}</p>)}
                <form onSubmit={(e) => comment(e, opened.id)} className="flex flex-col gap-2">
                  <input name="body" required maxLength={1000} placeholder="Ton commentaire" aria-label="Ton commentaire" className={input} />
                  <button className={button}>Envoyer</button>
                </form>
              </section>
              <p className="text-sm opacity-80">Proposée par {person(opened.author_id)?.display_name ?? "?"}</p>
              {(opened.author_id === mine?.id || isOwner) && (
                <div className="flex gap-3 text-sm">
                  <button className="underline" onClick={() => setEditing(true)}>Modifier</button>
                  <button className="underline text-red-700" onClick={() => remove(opened)}>Supprimer pour tout le monde</button>
                </div>
              )}
            </>
          )}
        </WishDialog>
      )}
      {!opened && toast}
    </main>
    <PageFooterArt />
    </>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<><PageHero title="Nos envies" /><main className="mx-auto max-w-2xl p-6">Chargement…</main></>}>
      <Envies />
    </Suspense>
  );
}
