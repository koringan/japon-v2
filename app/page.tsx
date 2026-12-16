"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { supabase, currentSession, ensureSession, friendlyError, input, button } from "@/lib/supabase";
import { dateRange } from "@/lib/photos";
import Kirby from "@/components/Kirby";
import PageHero from "@/components/PageHero";
import PageFooterArt from "@/components/PageFooterArt";

const KANJI = ["一", "二", "三"];

type Trip = { id: string; name: string; start_date: string | null; end_date: string | null };

const STEPS = [
  ["01", "Chacun propose", "Lieux, restaurants, expériences : chaque participant ajoute ses envies, colle un lien ou décrit ce qu’il cherche. Priorités et votes révèlent ce qui compte pour tous."],
  ["02", "L’IA compose", "Un programme jour par jour, regroupé par quartier, qui répartit équitablement les envies indispensables de chacun et signale les désaccords."],
  ["03", "Ajuster, puis partir", "Échanges avec l’assistant, comparaison des versions, carte et trajets à pied. Tout est synchronisé en direct entre les participants."],
] as const;

const FEATURES = [
  ["Envies et votes", "Une bibliothèque commune avec priorités personnelles, commentaires et import depuis un lien."],
  ["Programme équitable", "Un indicateur montre la part des envies indispensables retenues pour chaque participant."],
  ["Carte et trajets", "Positions vérifiables sur OpenStreetMap, temps de marche calculés plutôt qu’inventés."],
  ["Assistant", "Une demande en langage naturel, une proposition à confirmer : rien ne change sans accord."],
] as const;

export default function Home() {
  const router = useRouter();
  const [trips, setTrips] = useState<Trip[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    (async () => {
      // Pas de session = aucun voyage à lister : on n'en crée une qu'au moment de créer un voyage.
      if (!(await currentSession())) return;
      const { data, error } = await supabase()
        .from("trips").select("id,name,start_date,end_date").order("created_at", { ascending: false });
      if (error) setError(friendlyError(error.message));
      else setTrips(data ?? []);
    })().catch((e) => setError(friendlyError(e.message)));
  }, []);

  async function create(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const place = (k: string) => String(f.get(k) ?? "").trim() || null;
    const start = String(f.get("start") ?? ""), end = String(f.get("end") ?? "");
    setError("");
    if (start && end && end < start) return setError("La date de retour doit être le même jour ou après la date de départ.");
    setBusy(true);
    try {
      await ensureSession();
      const base = {
        p_name: f.get("name"),
        p_destination: f.get("destination"),
        p_start: start || null,
        p_end: end || null,
        p_display_name: f.get("me"),
      };
      let { data, error } = await supabase().rpc("create_trip", { ...base, p_arrival: place("arrival"), p_departure: place("departure") });
      if (error && /PGRST202|could not find the function/i.test(`${error.code ?? ""} ${error.message}`)) {
        // Migration 0012 pas encore appliquée : ancienne fonction (5 paramètres), puis mise à jour de l'arrivée et du départ.
        ({ data, error } = await supabase().rpc("create_trip", base));
        if (!error && (place("arrival") || place("departure"))) {
          const upd = await supabase().from("trips").update({ arrival_place: place("arrival"), departure_place: place("departure") }).eq("id", data);
          if (upd.error) console.warn("Arrivée et départ non enregistrés :", upd.error.message); // renseignables ensuite depuis la page du voyage
        }
      }
      if (error) {
        setBusy(false);
        return setError(friendlyError(error.message));
      }
      router.push(`/trip/${data}`);
    } catch (err) {
      setBusy(false);
      setError(friendlyError((err as Error).message));
    }
  }

  return (
    <div className="trip-layout">
      <PageHero full title="Préparez ensemble votre voyage au Japon" subtitle="Organisez vos envies, l’IA compose le programme" />
    <main className="mk-landing">
      <div className="mk-cta">
        <a href="#creer" className={button}>Créer un voyage</a>
        <a href="#comment" className="btn-ghost">Comment ça marche</a>
        <small>Gratuit, sans compte : les proches rejoignent avec un simple lien.</small>
      </div>

      <section id="comment" className="mx-auto max-w-5xl scroll-mt-20 px-6 pt-14">
        <h2 className="wave-title text-3xl">Comment ça marche</h2>
        <ol className="mt-8 grid gap-6 md:grid-cols-3">
          {STEPS.map(([n, title, text], i) => (
            <li key={n}>
              <span aria-hidden className="hanko">{KANJI[i]}</span>
              <span className="sr-only">Étape {n}</span>
              <h3 className="mt-1 text-xl">{title}</h3>
              <p className="mt-2 text-stone-700">{text}</p>
            </li>
          ))}
        </ol>
        <aside aria-label="Exemple de journée" className="card relative mx-auto mt-16 max-w-xl p-6">
          <Kirby outfit="traveler" className="float absolute -top-14 right-4 w-24" />
          <p className="text-xs font-medium tracking-[0.18em] text-stone-500">EXEMPLE · JOUR 2 · KYOTO</p>
          <ul className="mt-4 divide-y divide-stone-300 text-sm">
            {[["Matin", "Fushimi Inari", "2 h"], ["Midi", "Déjeuner au marché de Nishiki", "1 h"], ["Après-midi", "Quartier de Gion", "3 h"], ["Soirée", "Dîner à Pontocho", "2 h"]].map(([slot, what, d]) => (
              <li key={slot} className="flex items-baseline gap-4 py-2.5">
                <span className="w-20 shrink-0 font-medium text-red-800">{slot}</span>
                <span className="flex-1">{what}</span>
                <span className="text-stone-500">{d}</span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-stone-500">Illustration d’une journée générée.</p>
        </aside>
        <div className="mt-14 grid gap-4 sm:grid-cols-2">
          {FEATURES.map(([title, text]) => (
            <div key={title} className="card p-5">
              <h3 className="text-lg">{title}</h3>
              <p className="mt-1 text-sm text-stone-700">{text}</p>
            </div>
          ))}
        </div>
      </section>

      <section id="creer" className="mx-auto max-w-5xl scroll-mt-20 px-6 pt-16">
        <div className="mx-auto max-w-xl space-y-8">
          <h2 className="wave-title text-3xl">Commencer</h2>
          {trips.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-lg">Mes voyages</h3>
              {trips.map((t) => (
                <Link key={t.id} href={`/trip/${t.id}`} className="trip-card lift block p-4">
                  <span className="font-medium">{t.name}</span>
                  {t.start_date && <span className="ml-2 text-sm text-stone-500">{dateRange(t.start_date, t.end_date)}</span>}
                </Link>
              ))}
            </div>
          )}
          <form onSubmit={create} className="trip-panel space-y-3 p-5 sm:p-6">
            <h3 className="text-lg">Créer un voyage</h3>
            <input name="name" required maxLength={80} placeholder="Nom du voyage" aria-label="Nom du voyage" className={input} />
            <input name="destination" defaultValue="Japon" placeholder="Destination" aria-label="Destination" className={input} />
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="min-w-0 text-sm text-stone-500">Départ<input name="start" type="date" required className={input} /></label>
              <label className="min-w-0 text-sm text-stone-500">Retour<input name="end" type="date" required className={input} /></label>
            </div>
            <input name="arrival" maxLength={120} placeholder="Arrivée (ex. Tokyo Narita)" aria-label="Point d'arrivée" className={input} />
            <input name="departure" maxLength={120} placeholder="Départ (ex. Osaka Kansai)" aria-label="Point de départ" className={input} />
            <input name="me" required maxLength={40} placeholder="Ton prénom" aria-label="Ton prénom" className={input} />
            <button disabled={busy} className={button + " w-full"}>Créer le voyage</button>
          </form>
          {error && <p role="alert" className="text-red-700">{error}</p>}
        </div>
      </section>
    </main>
      <PageFooterArt />
    </div>
  );
}
