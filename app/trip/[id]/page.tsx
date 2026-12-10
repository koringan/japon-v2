"use client";
import { Suspense, useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { supabase, ensureSession, friendlyError, input, button } from "@/lib/supabase";
import Kirby from "@/components/Kirby";
import KirbySushiAnimation from "@/components/KirbySushiAnimation";
import PlaceThumbnail from "@/components/PlaceThumbnail";
import JapanHeroArt from "@/components/JapanHeroArt";

type Trip = {
  id: string; name: string; destination: string; start_date: string | null; end_date: string | null;
  arrival_place?: string | null; departure_place?: string | null;
};
type Person = { id: string; user_id: string; display_name: string; color: string; role: string };
type Invite = { id: string; token: string; expires_at: string };
type Activity = { id: string; name: string; description: string | null; city: string | null; place: string | null; category: string; duration_min: number | null; budget_eur: number | null };

function TripPage() {
  const { id } = useParams<{ id: string }>();
  const [me, setMe] = useState("");
  const [trip, setTrip] = useState<Trip | null>(null);
  const [people, setPeople] = useState<Person[]>([]);
  const [activities, setActivities] = useState<Activity[]>([]);
  const [invites, setInvites] = useState<Invite[]>([]);
  const [error, setError] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [recovery, setRecovery] = useState("");
  const [stats, setStats] = useState({ acts: 0, located: 0, cities: [] as string[], version: null as null | { version_no: number; created_at: string } });

  const load = useCallback(async () => {
    const sb = supabase();
    const [t, p, i] = await Promise.all([
      sb.from("trips").select("*").eq("id", id).maybeSingle(),
      sb.from("participants").select("*").eq("trip_id", id).order("joined_at"),
      sb.from("invitations").select("id,token,expires_at").eq("trip_id", id)
        .is("revoked_at", null).gt("expires_at", new Date().toISOString()).order("created_at", { ascending: false }),
    ]);
    const err = t.error ?? p.error ?? i.error;
    if (err) setError(friendlyError(err.message));
    setTrip(t.data);
    setPeople(p.data ?? []);
    setInvites(i.data ?? []);
    const [a, l, v] = await Promise.all([
      sb.from("activities").select("id,name,description,city,place,category,duration_min,budget_eur").eq("trip_id", id).order("created_at", { ascending: false }),
      sb.from("locations").select("activity_id").eq("trip_id", id),
      sb.from("itinerary_versions").select("version_no,created_at").eq("trip_id", id).order("version_no", { ascending: false }).limit(1).maybeSingle(),
    ]);
    setActivities((a.data ?? []) as Activity[]);
    setStats({
      acts: a.data?.length ?? 0, located: l.data?.length ?? 0, version: v.data,
      cities: [...new Set((a.data ?? []).map((x) => x.city).filter(Boolean))] as string[],
    });
    setLoaded(true);
  }, [id]);

  useEffect(() => {
    const sb = supabase();
    let channel: RealtimeChannel | undefined;
    ensureSession()
      .then((s) => {
        setMe(s.user.id);
        load();
        channel = sb.channel(`trip-${id}`);
        for (const table of ["participants", "invitations", "activities", "locations", "itinerary_versions"]) {
          channel.on("postgres_changes", { event: "*", schema: "public", table, filter: `trip_id=eq.${id}` }, load);
        }
        channel.subscribe();
      })
      .catch((e) => setError(friendlyError(e.message)));
    return () => {
      if (channel) sb.removeChannel(channel);
    };
  }, [id, load]);

  const isOwner = people.find((p) => p.user_id === me)?.role === "owner";

  async function invite() {
    const { error } = await supabase().rpc("create_invitation", { p_trip_id: id, p_hours: 72 });
    if (error) setError(friendlyError(error.message));
    else load();
  }
  async function savePlaces(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const v = (k: string) => String(f.get(k) ?? "").trim() || null;
    const { error } = await supabase().from("trips").update({ arrival_place: v("arrival"), departure_place: v("departure") }).eq("id", id);
    if (error) setError(friendlyError(error.message));
    else load();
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
  const link = (t: string) => `${location.origin}/join/${t}`;

  const steps: [string, boolean][] = [
    ["Inviter les autres participants", people.length > 1],
    ["Indiquer l'arrivée et le départ", !!(trip?.arrival_place && trip?.departure_place)],
    ["Ajouter des envies", stats.acts > 0],
    ["Géolocaliser les envies", stats.acts > 0 && stats.located >= stats.acts],
    ["Générer le programme", !!stats.version],
  ];
  const todo = steps.filter((s) => !s[1]);
  const pct = Math.round((100 * (steps.length - todo.length)) / steps.length);
  const fmt = (d: string) => new Date(d + "T00:00:00").toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
  const left = trip?.start_date ? Math.ceil((new Date(trip.start_date + "T00:00:00").getTime() - Date.now()) / 86400000) : 0;
  if (loaded && !trip && !error) {
    return (
      <main className="mx-auto max-w-xl p-6">
        <p>Voyage introuvable, ou tu n&apos;en fais pas partie.</p>
        <Link href="/" className="underline">Retour</Link>
      </main>
    );
  }

  return (
    <main className="trip-dashboard">
      <section className="dashboard-banner">
        <div className="dashboard-banner-art" aria-hidden="true"><JapanHeroArt /></div>
        <div className="dashboard-banner-kirby"><KirbySushiAnimation className="kirby-sushi-animation w-52 sm:w-60" /></div>
        <div className="dashboard-banner-copy">
          <p>🌸 旅へようこそ 🌸</p>
          <h1>{trip?.name || "Mon Voyage au Japon"}</h1>
          <h2>{trip?.destination || "Préparons ensemble une belle aventure !"}</h2>
          <span className="dashboard-banner-date">▦ {trip?.start_date ? ("Du " + fmt(trip.start_date) + " au " + (trip.end_date ? fmt(trip.end_date) : "?")) : "Dates à définir"}</span>
        </div>
      </section>

      <section className="dashboard-main-grid">
        <article className="dashboard-trip-card">
          <div className="dashboard-trip-card-heading"><h2><span>🧳</span> Mon voyage</h2><Link href={"/trip/" + id + "/programme"} className="dashboard-program-button">Voir le programme <span>→</span></Link></div>
          <div className="dashboard-trip-card-content">
            <div className="dashboard-trip-photo" role="img" aria-label="Paysage japonais avec pagode" />
            <div className="dashboard-trip-details">
              <p><span>▦</span> {trip?.start_date ? (fmt(trip.start_date) + " – " + (trip.end_date ? fmt(trip.end_date) : "?")) : "Dates à définir"}</p>
              <p><span>⌖</span> {trip?.destination || "Japon"}</p>
              <p><span>♟</span> {people.length} voyageur{people.length > 1 ? "s" : ""}</p>
              {left > 0 && <p className="dashboard-departure">Départ dans {left} jour{left > 1 ? "s" : ""}</p>}
            </div>
          </div>
          <div className="dashboard-trip-progress"><strong>Votre voyage est à <b>{pct}%</b></strong><div><span style={{width: pct + "%"}} /></div><Kirby mood="happy" className="w-16" /></div>
        </article>

        <article className="dashboard-wishes-panel">
          <div className="dashboard-panel-heading">
            <h2><span>★</span> Mes envies</h2>
            <Link href={`/trip/${id}/envies`}>Voir tout →</Link>
          </div>
          <div className="dashboard-wishes-row">
            {activities.slice(0, 3).map((a) => (
              <Link key={a.id} href={`/trip/${id}/envies`} className="dashboard-wish-tile">
                <div className="dashboard-wish-image"><PlaceThumbnail name={a.name} place={a.place} city={a.city} category={a.category} /></div>
                <strong>{a.name}</strong>
                <small>{[a.city, a.place].filter(Boolean).join(" · ") || "À découvrir"}</small>
              </Link>
            ))}
            <Link href={`/trip/${id}/envies`} className="dashboard-add-wish"><span>＋</span>Ajouter une envie</Link>
          </div>
          {!activities.length && <p className="dashboard-empty-note">Vos plus belles découvertes commenceront ici. Ajoutez votre première envie !</p>}
        </article>
      </section>

      <Link href={"/trip/" + id + "/envies"} className="dashboard-assistant">
        <div className="dashboard-assistant-kirby"><Kirby mood="celebrate" className="w-24 sm:w-28" /></div>
        <div className="dashboard-assistant-content">
          <strong>Prêt pour de nouvelles aventures ?</strong>
          <span>Explorez, découvrez, et ajoutez encore plus d'envies à votre voyage !</span>
        </div>
        <span className="dashboard-assistant-send">Découvrir mes envies <b>→</b></span>
      </Link>

      <details className="dashboard-management">
        <summary>Gérer les détails du voyage et les participants</summary>
        {isOwner ? (
          <form key={trip?.id} onSubmit={savePlaces} className="card space-y-2 border border-stone-300 p-4 text-sm">
            <h2 className="font-medium">Arrivée et départ</h2>
            <input name="arrival" maxLength={120} defaultValue={trip?.arrival_place ?? ""} placeholder="Arrivée (ex. Tokyo Narita)" className={input} />
            <input name="departure" maxLength={120} defaultValue={trip?.departure_place ?? ""} placeholder="Départ (ex. Osaka Kansai)" className={input} />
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
          {todo.length > 0 && <p>Prochaines étapes : {todo.map((s) => s[0]).join(" · ")}</p>}
        </section>
        <section className="space-y-2">
          <h2 className="font-medium">Participants ({people.length})</h2>
          {people.map((p) => <div key={p.id} className="flex items-center gap-2"><span className="grid h-8 w-8 place-items-center rounded-full text-sm font-medium text-white" style={{ background: p.color }}>{p.display_name.slice(0,1).toUpperCase()}</span>{p.display_name}{p.user_id === me && <span className="text-sm opacity-70">(toi)</span>}{p.role === "owner" && <span className="text-sm opacity-70">créateur</span>}</div>)}
        </section>
        {isOwner && <section className="space-y-2">
          <h2 className="font-medium">Invitations</h2>
          {invites.map((v) => <div key={v.id} className="space-y-1 rounded border border-stone-300 p-3 text-sm"><code className="break-all">{link(v.token)}</code><div className="flex flex-wrap gap-3"><button className="underline" onClick={() => navigator.clipboard.writeText(link(v.token))}>Copier</button><button className="underline" onClick={() => revoke(v)}>Révoquer</button><span className="opacity-70">expire le {new Date(v.expires_at).toLocaleString("fr-FR")}</span></div></div>)}
          <button className={button} onClick={invite}>Créer un lien (valable 72 h)</button>
        </section>}
        <section className="space-y-2 text-sm"><h2 className="font-medium">Changer d&apos;appareil</h2><button className="underline" onClick={recoverLink}>Créer un lien de reconnexion (24 h, usage unique)</button>{recovery && <><code className="block break-all">{location.origin}/recover/{recovery}</code><p>Ouvre ce lien sur l&apos;autre appareil : ton identité y sera transférée et l&apos;appareil actuel la perdra.</p></>}</section>
      </details>
      {error && <p role="alert" className="px-4 text-red-700">{error}</p>}
    </main>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<main className="mx-auto max-w-xl p-6">Chargement…</main>}>
      <TripPage />
    </Suspense>
  );
}
