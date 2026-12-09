"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { supabase, ensureSession, friendlyError, input, button } from "@/lib/supabase";
import Kirby from "@/components/Kirby";
import Waves from "@/components/Waves";

// [position %, délai s, taille px, durée s]
const PETALS = [[6, 0, 12, 14], [18, 4, 9, 17], [31, 2, 14, 15], [47, 7, 10, 18], [60, 1, 13, 16], [72, 5, 9, 14], [84, 3, 12, 19], [93, 8, 10, 15]];

type Trip = { id: string; name: string; start_date: string | null; end_date: string | null };

const STEPS = [
  ["一", "Chacun ajoute ses envies", "Temples, restaurants, quartiers secrets… chacun partage ce qui lui fait envie et vote pour ses incontournables."],
  ["二", "Kirby compose le voyage", "L’IA organise vos idées jour par jour, rapproche les lieux par quartier et trouve un équilibre pour tout le monde."],
  ["三", "Vous ajustez ensemble", "Discutez, modifiez le programme et retrouvez vos étapes sur la carte. Tout le monde voit les changements."],
] as const;

const INSPIRATIONS = [
  { title: "Tokyo", subtitle: "L’énergie de la ville", image: "https://images.unsplash.com/photo-1503899036084-c55cdd92da26?auto=format&fit=crop&w=900&q=85", tag: "Vibrante" },
  { title: "Kyoto", subtitle: "Le Japon traditionnel", image: "https://images.unsplash.com/photo-1493976040374-85c8e12f0c0e?auto=format&fit=crop&w=900&q=85", tag: "Culture" },
  { title: "Mont Fuji", subtitle: "Une parenthèse nature", image: "https://images.unsplash.com/photo-1478436127897-769e1b3f0f36?auto=format&fit=crop&w=900&q=85", tag: "Évasion" },
] as const;

export default function Home() {
  const router = useRouter();
  const [trips, setTrips] = useState<Trip[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    (async () => {
      await ensureSession();
      const { data, error } = await supabase()
        .from("trips").select("id,name,start_date,end_date").order("created_at", { ascending: false });
      if (error) setError(friendlyError(error.message));
      else setTrips(data ?? []);
    })().catch((e) => setError(friendlyError(e.message)));
  }, []);

  async function create(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    setError("");
    const { data, error } = await supabase().rpc("create_trip", {
      p_name: f.get("name"),
      p_destination: f.get("destination"),
      p_start: f.get("start") || null,
      p_end: f.get("end") || null,
      p_display_name: f.get("me"),
    });
    if (error) {
      setBusy(false);
      return setError(friendlyError(error.message));
    }
    const place = (k: string) => String(f.get(k) ?? "").trim() || null;
    if (place("arrival") || place("departure")) {
      await supabase().from("trips").update({ arrival_place: place("arrival"), departure_place: place("departure") }).eq("id", data);
    }
    router.push(`/trip/${data}`);
  }

  return (
    <main className="home-page">
      <section className="home-hero">
        <div aria-hidden className="home-petals">
          {PETALS.map(([left, delay, size, dur]) => (
            <span key={left} className="petal" style={{ left: `${left}%`, width: size, height: size, animationDelay: `${delay}s`, animationDuration: `${dur}s` }} />
          ))}
        </div>
        <div className="home-hero-photo" aria-hidden="true" />
        <div className="home-hero-shade" />
        <div className="home-hero-inner">
          <div className="home-hero-copy rise">
            <span className="home-eyebrow"><span /> 旅のしおり · VOTRE CARNET DE VOYAGE</span>
            <h1>Le Japon vous attend.<br /><em>Rêvez-le ensemble.</em></h1>
            <p>Vos envies, vos découvertes et un soupçon de magie : préparez un voyage qui vous ressemble, tous ensemble.</p>
            <div className="mt-7 flex flex-wrap gap-3">
              <a href="#creer" className="home-primary">Créer mon voyage <span aria-hidden>↗</span></a>
              <a href="#comment" className="home-secondary">Découvrir le concept</a>
            </div>
            <div className="home-trust"><span>✿</span> Gratuit · Collaboratif · Pensé pour le Japon</div>
          </div>
          <div className="home-hero-mascot rise rise-2">
            <div className="home-sticker"><span>こんにちは !</span><Kirby outfit="traveler" className="w-40 sm:w-52" /><small>Kirby, votre compagnon de voyage</small></div>
          </div>
          <div className="home-photo-caption"><span>01 / 03</span> Kyoto, au fil des saisons</div>
        </div>
        <div className="home-scroll-mark"><span /> Faites défiler</div>
      </section>

      <section className="home-intro mx-auto max-w-6xl px-5 py-16 sm:px-8 sm:py-24">
        <div className="home-section-heading">
          <span className="home-kicker">L’INSPIRATION DU VOYAGE</span>
          <h2>Un pays, mille façons de le découvrir.</h2>
          <p>Des néons de Tokyo aux ruelles paisibles de Kyoto, composez votre propre aventure.</p>
        </div>
        <div className="home-inspiration-grid">
          {INSPIRATIONS.map((item, i) => (
            <article key={item.title} className={`home-inspiration-card inspiration-${i + 1}`}>
              <img src={item.image} alt={item.title} loading="lazy" />
              <span className="home-image-tag">{item.tag}</span>
              <div className="home-image-caption"><h3>{item.title}</h3><p>{item.subtitle}</p></div>
            </article>
          ))}
        </div>
        <div className="home-note"><span>✿</span><p><strong>Le plus beau voyage est celui qu’on imagine à plusieurs.</strong><br />Gardez vos idées au même endroit, puis laissez Kirby vous aider à les transformer en souvenirs.</p><Kirby outfit="heart" className="w-16 shrink-0" /></div>
      </section>

      <section id="comment" className="home-how-section scroll-mt-20">
        <div className="mx-auto max-w-6xl px-5 py-16 sm:px-8 sm:py-20">
          <div className="home-section-heading">
            <span className="home-kicker">SIMPLE COMME BONJOUR</span>
            <h2>De la première idée au grand départ.</h2>
            <p>Tout ce qu’il faut pour organiser un voyage à plusieurs, sans tableur interminable.</p>
          </div>
          <ol className="home-steps">
            {STEPS.map(([kanji, title, description], i) => (
              <li key={kanji} className="home-step">
                <span className="home-step-number">0{i + 1}</span>
                <span className="home-step-kanji">{kanji}</span>
                <h3>{title}</h3>
                <p>{description}</p>
              </li>
            ))}
          </ol>
          <div className="home-feature-strip">
            <span>✿ Envies et votes</span><span>✿ Programme équilibré</span><span>✿ Carte et trajets</span><span>✿ Assistant intelligent</span>
          </div>
        </div>
      </section>

      <section id="creer" className="home-create-section scroll-mt-20">
        <div className="mx-auto grid max-w-6xl gap-10 px-5 py-16 sm:px-8 sm:py-24 lg:grid-cols-[.9fr_1.1fr] lg:items-start">
          <div className="home-create-copy">
            <span className="home-kicker">À VOUS DE JOUER</span>
            <h2>Votre aventure<br /><em>commence ici.</em></h2>
            <p>Créez votre carnet, invitez vos proches et commencez à collectionner les idées. Kirby s’occupe de vous guider.</p>
            <Kirby outfit="traveler" className="mt-5 w-36" />
            {trips.length > 0 && (
              <div className="home-existing-trips">
                <h3>Vos carnets en cours</h3>
                {trips.map((t) => (
                  <Link key={t.id} href={`/trip/${t.id}`} className="home-existing-trip">
                    <span className="home-trip-icon">旅</span>
                    <span><strong>{t.name}</strong>{t.start_date && <small>{t.start_date} au {t.end_date ?? "?"}</small>}</span>
                    <span className="ml-auto">↗</span>
                  </Link>
                ))}
              </div>
            )}
          </div>
          <form onSubmit={create} className="home-create-card">
            <div className="home-form-heading"><span className="home-form-icon">✿</span><div><h3>Créer un nouveau carnet</h3><p>Quelques détails et c’est parti !</p></div></div>
            <label>Nom du voyage<input name="name" required placeholder="Ex. Notre aventure au Japon" className={input} /></label>
            <label>Destination<input name="destination" defaultValue="Japon" placeholder="Destination" className={input} /></label>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label>Départ<input name="start" type="date" required className={input} /></label>
              <label>Retour<input name="end" type="date" required className={input} /></label>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label>Lieu d’arrivée<input name="arrival" maxLength={120} placeholder="Ex. Tokyo Narita" className={input} /></label>
              <label>Lieu de départ<input name="departure" maxLength={120} placeholder="Ex. Osaka Kansai" className={input} /></label>
            </div>
            <label>Votre prénom<input name="me" required maxLength={40} placeholder="Comment vous appeler ?" className={input} /></label>
            <button disabled={busy} className="home-primary w-full justify-center">{busy ? "Création en cours…" : "Créer mon voyage"} <span aria-hidden>↗</span></button>
            {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
            <p className="home-form-footnote">Aucun compte compliqué à créer. Vos proches rejoignent avec un lien.</p>
          </form>
        </div>
      </section>
      <Waves back="fill-sakura-300/50" front="fill-stone-100" className="-mb-px" />
    </main>
  );
}
