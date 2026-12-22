"use client";
import { Suspense, useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Image from "next/image";
import { Sparkles, Star, CalendarDays, Users, ArrowRight, Heart, Plus, Send, Clock, Check, Circle, ListChecks } from "lucide-react";
import Link from "next/link";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { supabase, ensureSession, friendlyError, input, button } from "@/lib/supabase";
import CopyButton from "@/components/CopyButton";
import ErrorToast from "@/components/ErrorToast";
import Kirby from "@/components/Kirby";
import KirbySushi from "@/components/KirbySushi";
import TodayCard from "@/components/TodayCard";
import { PlacePhoto } from "@/components/PlaceThumbnail";
import { photoFor, dateRange } from "@/lib/photos";
import { PRIORITY_WEIGHT } from "@/lib/activities";
import { countdownLabel } from "@/lib/dates";
import { isoToday } from "@/lib/today";
import { cacheGet, cacheDrop, useCacheSnapshot } from "@/lib/pageCache";
import { daysBetween, shiftLatestItinerary } from "@/lib/itinerary";

type Trip = {
  id: string; name: string; destination: string; start_date: string | null; end_date: string | null;
  arrival_place?: string | null; departure_place?: string | null;
};
type Person = { id: string; user_id: string; display_name: string; color: string; role: string };
type Invite = { id: string; token: string; expires_at: string };
type Activity = { id: string; name: string; description: string | null; city: string | null; place: string | null; category: string; duration_min: number | null; budget_eur: number | null };
type Snapshot = {
  trip: Trip | null; people: Person[]; activities: Activity[]; invites: Invite[];
  voteStats: Record<string, { count: number; score: number }>;
  manual: Record<string, { lat: number; lon: number }>;
  stats: { acts: number; located: number; cities: string[]; version: null | { version_no: number; created_at: string } };
};

function TripPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  // Données déjà vues pendant la session : affichées tout de suite, puis rafraîchies par load().
  const [seen] = useState(() => cacheGet<Snapshot>(`accueil:${id}`));
  // count = votes favorables (hors « Pas pour moi »), score = classement pondéré par la priorité choisie.
  const [voteStats, setVoteStats] = useState<Record<string, { count: number; score: number }>>(seen?.voteStats ?? {});
  const [me, setMe] = useState("");
  const [trip, setTrip] = useState<Trip | null>(seen?.trip ?? null);
  const [people, setPeople] = useState<Person[]>(seen?.people ?? []);
  const [activities, setActivities] = useState<Activity[]>(seen?.activities ?? []);
  const [invites, setInvites] = useState<Invite[]>(seen?.invites ?? []);
  const [error, setError] = useState("");
  const [loadError, setLoadError] = useState("");
  const [loaded, setLoaded] = useState(Boolean(seen));
  const [recovery, setRecovery] = useState("");
  const [manual, setManual] = useState<Snapshot["manual"]>(seen?.manual ?? {});
  const [preview, setPreview] = useState(false);
  const [manageOpen, setManageOpen] = useState(false);
  const [notice, setNotice] = useState("");
  const [stats, setStats] = useState(seen?.stats ?? { acts: 0, located: 0, cities: [] as string[], version: null as null | { version_no: number; created_at: string } });

  const load = useCallback(async () => {
    const sb = supabase();
    // Sept requêtes indépendantes : une seule vague (avant, deux vagues à la suite).
    const [t, p, i, a, l, v, vt] = await Promise.all([
      sb.from("trips").select("*").eq("id", id).maybeSingle(),
      sb.from("participants").select("*").eq("trip_id", id).order("joined_at"),
      sb.from("invitations").select("id,token,expires_at").eq("trip_id", id)
        .is("revoked_at", null).gt("expires_at", new Date().toISOString()).order("created_at", { ascending: false }),
      sb.from("activities").select("id,name,description,city,place,category,duration_min,budget_eur").eq("trip_id", id).order("created_at", { ascending: false }),
      sb.from("locations").select("activity_id,lat,lon,source").eq("trip_id", id),
      sb.from("itinerary_versions").select("version_no,created_at").eq("trip_id", id).order("version_no", { ascending: false }).limit(1).maybeSingle(),
      sb.from("votes").select("activity_id,priority").eq("trip_id", id),
    ]);
    const err = t.error ?? p.error ?? i.error ?? a.error ?? l.error ?? v.error ?? vt.error;
    // Une coupure passagère ne doit pas vider la page : on garde ce qui est affiché.
    if (err) return setLoadError(friendlyError(err.message));
    setLoadError("");
    setTrip(t.data);
    setPeople(p.data ?? []);
    setInvites(i.data ?? []);
    setActivities((a.data ?? []) as Activity[]);
    const stats2: Record<string, { count: number; score: number }> = {};
    for (const x of vt.data ?? []) {
      const cur = stats2[x.activity_id] ?? { count: 0, score: 0 };
      if (x.priority !== "no") cur.count += 1;
      cur.score += PRIORITY_WEIGHT[x.priority] ?? 0;
      stats2[x.activity_id] = cur;
    }
    setVoteStats(stats2);
    setManual(Object.fromEntries((l.data ?? []).filter((x) => x.source === "manual").map((x) => [x.activity_id, { lat: x.lat, lon: x.lon }])));
    setStats({
      acts: a.data?.length ?? 0, located: l.data?.length ?? 0, version: v.data,
      cities: [...new Set((a.data ?? []).map((x) => x.city).filter(Boolean))] as string[],
    });
    setLoaded(true);
  }, [id]);

  useEffect(() => {
    const sb = supabase();
    let channel: RealtimeChannel | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const reload = () => {
      clearTimeout(timer);
      timer = setTimeout(load, 400);
    };
    ensureSession()
      .then((s) => {
        setMe(s.user.id);
        load();
        channel = sb.channel(`trip-${id}`);
        for (const table of ["participants", "invitations", "activities", "votes", "locations", "itinerary_versions"]) {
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

  useCacheSnapshot(`accueil:${id}`, { trip, people, activities, invites, voteStats, manual, stats } satisfies Snapshot, loaded);

  const isOwner = people.find((p) => p.user_id === me)?.role === "owner";

  async function invite() {
    const { error } = await supabase().rpc("create_invitation", { p_trip_id: id, p_hours: 72 });
    if (error) setError(friendlyError(error.message));
    else load();
  }
  async function saveTrip(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const v = (k: string) => String(f.get(k) ?? "").trim() || null;
    const name = v("name"), start = v("start"), end = v("end");
    setError("");
    setNotice("");
    if (!name) return setError("Le nom du voyage est obligatoire.");
    if (start && end && end < start) return setError("La date de retour doit être le même jour ou après la date de départ.");
    const oldStart = trip?.start_date ?? null, oldEnd = trip?.end_date ?? null;
    const { error } = await supabase().from("trips").update({
      name, destination: v("destination") ?? "Japon", start_date: start, end_date: end,
      arrival_place: v("arrival"), departure_place: v("departure"),
    }).eq("id", id);
    if (error) return setError(friendlyError(error.message));
    setNotice("Modifications enregistrées.");
    // Un programme existant garde ses anciens jours : on propose de le décaler si la durée du voyage n'a pas changé.
    if (stats.version && oldStart && start && start !== oldStart) {
      const delta = daysBetween(oldStart, start);
      const sameLength = !!oldEnd && !!end && daysBetween(oldStart, oldEnd) === daysBetween(start, end);
      if (sameLength && confirm(`Décaler aussi le programme existant de ${Math.abs(delta)} jour${Math.abs(delta) > 1 ? "s" : ""} ${delta > 0 ? "plus tard" : "plus tôt"} ? Une nouvelle version est créée, l'ancienne reste restaurable.`)) {
        try {
          await shiftLatestItinerary(id, delta);
          setNotice("Dates enregistrées, programme décalé (nouvelle version).");
        } catch (err) {
          setError("Dates enregistrées, mais le programme n'a pas pu être décalé : " + friendlyError((err as Error).message));
        }
      } else {
        setNotice("Dates enregistrées. Le programme garde ses anciens jours : actualise-le ou régénère-le depuis la page Programme.");
      }
    }
    load();
  }
  function openManage() {
    setManageOpen(true);
    setTimeout(() => document.getElementById("gerer")?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
  }
  async function recoverLink() {
    const { data, error } = await supabase().rpc("create_recovery_link", { p_trip_id: id });
    if (error) setError(friendlyError(error.message));
    else setRecovery(data);
  }
  async function revoke(inv: Invite) {
    const { error } = await supabase().from("invitations").update({ revoked_at: new Date().toISOString() }).eq("id", inv.id);
    if (error) setError(friendlyError(error.message));
    else load();
  }
  async function leave() {
    if (!confirm("Quitter ce voyage ? Tes votes et tes commentaires seront supprimés ; tes envies restent au groupe.")) return;
    const { error } = await supabase().rpc("leave_trip", { p_trip_id: id });
    if (error) setError(friendlyError(error.message));
    else { cacheDrop(id); router.push("/"); }
  }
  async function removeTrip() {
    if (!confirm(`Supprimer définitivement « ${trip?.name ?? "ce voyage"} » pour tous les participants ? Envies, votes et programmes seront perdus.`)) return;
    const { error } = await supabase().rpc("delete_trip", { p_trip_id: id });
    if (error) setError(friendlyError(error.message));
    else { cacheDrop(id); router.push("/"); }
  }
  const link = (t: string) => `${location.origin}/join/${t}`;

  // manage : l'étape se fait dans « Gérer les détails du voyage » (réservé au créateur) ; href : dans une autre page.
  const steps: { label: string; done: boolean; manage?: boolean; href?: string }[] = [
    { label: "Inviter les autres participants", done: people.length > 1, manage: true },
    { label: "Indiquer l'arrivée et le départ", done: !!(trip?.arrival_place && trip?.departure_place), manage: true },
    { label: "Ajouter des envies", done: stats.acts > 0, href: `/trip/${id}/envies` },
    { label: "Géolocaliser les envies", done: stats.acts > 0 && stats.located >= stats.acts, href: `/trip/${id}/carte` },
    { label: "Générer le programme", done: !!stats.version, href: `/trip/${id}/programme` },
  ];
  const todo = steps.filter((s) => !s.done);
  const pct = Math.round((100 * (steps.length - todo.length)) / steps.length);
  const countdown = countdownLabel(trip?.start_date, trip?.end_date);
  const today = isoToday(new Date());
  const ongoing = !!trip?.start_date && today >= trip.start_date && today <= (trip.end_date ?? trip.start_date);
  const upcoming = !!trip?.start_date && today < trip.start_date;
  const top = [...activities].sort((x, y) => (voteStats[y.id]?.score ?? 0) - (voteStats[x.id]?.score ?? 0)).slice(0, 3);
  if (loaded && !trip && !error) {
    return (
      <main className="mx-auto max-w-xl p-6">
        <p>Voyage introuvable, ou tu n&apos;en fais pas partie.</p>
        <Link href="/" className="underline">Retour</Link>
      </main>
    );
  }

  return (
    <main className="trip-dashboard mk-page">
      <section className="mk-hero">
        <Image src="/home/hero.jpg" alt="" width={1536} height={354} priority sizes="100vw" className="mk-hero-img" />
        <div className="mk-hero-copy">
          <h1>Bienvenue sur Japan Trip Planner !</h1>
          <p>Organisez votre voyage au Japon ensemble</p>
        </div>
        <KirbySushi className="mk-hero-feast" />
      </section>

      <div className="mk-wrap">
        {stats.version && (ongoing || (preview && upcoming)) && (
          <TodayCard tripId={id} version={stats.version.version_no} acts={activities} manual={manual} preview={!ongoing} onClosePreview={() => setPreview(false)} />
        )}
        <section className="mk-grid">
          <article className="mk-card">
            <h2><Sparkles size={30} className="text-[#ffb21f]" fill="#ffb21f" /> Mon voyage</h2>
            <div className="mk-trip-body">
              <Image src="/home/trip-cover.jpg" alt="Pagode japonaise sous les cerisiers en fleurs" width={240} height={181} className="mk-trip-cover" />
              <div className="mk-trip-info">
                {trip?.name && <p className="mk-trip-name">{trip.name}</p>}
                <p><CalendarDays size={24} />{dateRange(trip?.start_date, trip?.end_date)}{isOwner && <button type="button" className="mk-edit-link" onClick={openManage}>Modifier</button>}</p>
                {countdown && <p><Clock size={24} />{countdown}{upcoming && stats.version && !preview && <button type="button" className="mk-edit-link" onClick={() => { setPreview(true); window.scrollTo({ top: 0, behavior: "smooth" }); }}>Aperçu du jour J</button>}</p>}
                <p><Users size={24} />{people.length} voyageur{people.length > 1 ? "s" : ""}</p>
                <Link href={`/trip/${id}/programme`} className="mk-pink-btn">Voir mon programme <ArrowRight size={20} /></Link>
              </div>
            </div>
          </article>

          <article className="mk-card">
            <div className="mk-wishes-head">
              <h2><Star size={32} className="text-[#ffb21f]" fill="#ffb21f" /> Mes envies</h2>
              <Link href={`/trip/${id}/envies`}>Voir tout <ArrowRight size={18} /></Link>
            </div>
            <div className="mk-wishes-row">
              {top.map((a) => {
                const photo = photoFor(a.name, a.place);
                const n = voteStats[a.id]?.count ?? 0;
                return (
                  <Link key={a.id} href={`/trip/${id}/envies`} className="mk-wish">
                    <div className="mk-wish-photo">
                      {photo ? <Image src={photo} alt="" width={180} height={124} /> : <PlacePhoto name={a.name} place={a.place} city={a.city} category={a.category} tripId={id} activityId={a.id} />}
                      <span className="mk-heart"><Heart size={16} fill="currentColor" /></span>
                    </div>
                    <strong>{a.name}</strong>
                    <small>({n} vote{n > 1 ? "s" : ""})</small>
                  </Link>
                );
              })}
              <Link href={`/trip/${id}/envies`} className="mk-add-wish"><Plus size={30} />Ajouter une envie</Link>
            </div>
            {!activities.length && <p className="mt-3 text-sm text-stone-600">Vos plus belles découvertes commenceront ici. Ajoutez votre première envie !</p>}
          </article>
        </section>

        {loaded && todo.length > 0 && (
          <article className="mk-card mk-steps" aria-labelledby="premiers-pas">
            <h2 id="premiers-pas"><ListChecks size={30} className="text-[#ffb21f]" /> Premiers pas · {pct} %</h2>
            <div className="mk-progress" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Préparation du voyage"><div style={{ width: `${pct}%` }} /></div>
            <ul>
              {steps.map((st) => (
                <li key={st.label} data-done={st.done}>
                  {st.done ? <Check size={20} aria-label="Fait" /> : <Circle size={20} aria-label="À faire" />}
                  {st.done || (st.manage && !isOwner) ? <span>{st.label}</span>
                    : st.manage ? <button type="button" onClick={openManage}>{st.label}</button>
                    : <Link href={st.href!}>{st.label}</Link>}
                </li>
              ))}
            </ul>
          </article>
        )}

        <form className="mk-chat" onSubmit={(e) => {
          e.preventDefault();
          const q = String(new FormData(e.currentTarget).get("q") ?? "").trim();
          router.push(`/trip/${id}/envies${q ? `?ask=${encodeURIComponent(q)}` : ""}`);
        }}>
          <Kirby className="mk-chat-kirby" />
          <div className="mk-chat-main">
            <span className="mk-bubble">Parlez-moi de vos envies !</span>
            <div className="mk-chat-form">
              <input name="q" maxLength={1000} placeholder="Ex: Visiter la tour de Tokyo, manger des ramen..." aria-label="Parlez-moi de vos envies" />
              <button className="mk-send" aria-label="Envoyer"><Send size={26} /></button>
            </div>
          </div>
        </form>

      </div>
      <div className="mk-footer-art" aria-hidden="true">
        <Image src="/home/torii.jpg" alt="" width={240} height={146} className="mk-torii" />
        <Image src="/home/waves.jpg" alt="" width={1536} height={74} className="mk-waves" />
      </div>
      <div className="mk-wrap">
      <details id="gerer" className="dashboard-management" open={manageOpen} onToggle={(e) => setManageOpen(e.currentTarget.open)}>
        <summary>Gérer les détails du voyage et les participants</summary>
        {isOwner ? (
          <form key={trip?.id} onSubmit={saveTrip} className="card space-y-2 border border-stone-300 p-4 text-sm">
            <h2 className="font-medium">Détails du voyage</h2>
            <input name="name" required maxLength={80} defaultValue={trip?.name ?? ""} placeholder="Nom du voyage" aria-label="Nom du voyage" className={input} />
            <input name="destination" defaultValue={trip?.destination ?? "Japon"} placeholder="Destination" aria-label="Destination" className={input} />
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="min-w-0 text-stone-500">Départ<input name="start" type="date" required defaultValue={trip?.start_date ?? ""} className={input} /></label>
              <label className="min-w-0 text-stone-500">Retour<input name="end" type="date" required defaultValue={trip?.end_date ?? ""} className={input} /></label>
            </div>
            <input name="arrival" maxLength={120} defaultValue={trip?.arrival_place ?? ""} aria-label="Point d'arrivée" placeholder="Arrivée (ex. Tokyo Narita)" className={input} />
            <input name="departure" maxLength={120} defaultValue={trip?.departure_place ?? ""} aria-label="Point de départ" placeholder="Départ (ex. Osaka Kansai)" className={input} />
            <button className={button}>Enregistrer</button>
          </form>
        ) : (
          (trip?.arrival_place || trip?.departure_place) && <p className="text-sm">Arrivée : {trip?.arrival_place ?? "?"} · Départ : {trip?.departure_place ?? "?"}</p>
        )}
        <section className="trip-card space-y-2 p-4 text-sm sm:p-5">
          <h2 className="font-medium">Préparation : {pct} %</h2>
          <div className="h-2.5 overflow-hidden rounded-full bg-stone-100"><div className="h-full rounded-full bg-red-800" style={{ width: `${pct}%` }} /></div>
          <p>{stats.acts} envie(s) proposée(s){stats.cities.length > 0 && ` · ${stats.cities.join(", ")}`}</p>
          {stats.version && <p>Programme : version {stats.version.version_no}, générée le {new Date(stats.version.created_at).toLocaleDateString("fr-FR")}</p>}
          {todo.length > 0 && <p>Prochaines étapes : {todo.map((s) => s.label).join(" · ")}</p>}
        </section>
        <section className="space-y-2">
          <h2 className="font-medium">Participants ({people.length})</h2>
          {people.map((p) => <div key={p.id} className="flex items-center gap-2"><span className="grid h-8 w-8 place-items-center rounded-full text-sm font-medium text-white" style={{ background: p.color }}>{p.display_name.slice(0,1).toUpperCase()}</span>{p.display_name}{p.user_id === me && <span className="text-sm opacity-70">(toi)</span>}{p.role === "owner" && <span className="text-sm opacity-70">créateur</span>}</div>)}
        </section>
        {isOwner && <section className="space-y-2">
          <h2 className="font-medium">Invitations</h2>
          {invites.map((v) => <div key={v.id} className="space-y-1 rounded border border-stone-300 p-3 text-sm"><code className="break-all">{link(v.token)}</code><div className="flex flex-wrap gap-3"><CopyButton text={link(v.token)} /><button className="underline" onClick={() => revoke(v)}>Révoquer</button><span className="opacity-70">expire le {new Date(v.expires_at).toLocaleString("fr-FR")}</span></div></div>)}
          <button className={button} onClick={invite}>Créer un lien (valable 72 h)</button>
        </section>}
        <section className="space-y-2 text-sm"><h2 className="font-medium">Changer d&apos;appareil</h2><button className="underline" onClick={recoverLink}>Créer un lien de reconnexion (24 h, usage unique)</button>{recovery && <><code className="block break-all">{location.origin}/recover/{recovery}</code><CopyButton text={`${location.origin}/recover/${recovery}`} /><p>Ouvre ce lien sur l&apos;autre appareil : ton identité y sera transférée et l&apos;appareil actuel la perdra.</p></>}</section>
        <section className="space-y-2 text-sm">
          <h2 className="font-medium">{isOwner ? "Supprimer le voyage" : "Quitter le voyage"}</h2>
          {isOwner
            ? <button className="underline text-red-700" onClick={removeTrip}>Supprimer ce voyage pour tous les participants</button>
            : <button className="underline text-red-700" onClick={leave}>Quitter ce voyage</button>}
        </section>
      </details>
      {notice && <p role="status" className="px-4 text-sm">{notice}</p>}
      <ErrorToast message={error || loadError} onClose={() => { setError(""); setLoadError(""); }} onRetry={!error && loadError ? load : undefined} />
      </div>
    </main>
  );
}

// Affiché avant que le JavaScript soit prêt : même bannière que la vraie page, donc l'image est déjà en route et rien ne saute.
function TripFallback() {
  return (
    <main className="trip-dashboard mk-page">
      <section className="mk-hero">
        <Image src="/home/hero.jpg" alt="" width={1536} height={354} priority sizes="100vw" className="mk-hero-img" />
        <div className="mk-hero-copy">
          <h1>Bienvenue sur Japan Trip Planner !</h1>
          <p>Organisez votre voyage au Japon ensemble</p>
        </div>
      </section>
    </main>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<TripFallback />}>
      <TripPage />
    </Suspense>
  );
}
