import Image from "next/image";

// Scène « Kirby mange un sushi » (bannière de l'accueil).
// Les poses de Kirby sont les images fournies (public/home/kirby/eat-*.webp : repos, bouche ouverte, content), affichées
// à tour de rôle et animées par transformations (déplacement, étirement, rotation) : aucune pose n'est dessinée ici.
// Les sushis (nigiri saumon, maki, tamago) sont des dessins SVG originaux, sans personnage ni marque.

function Salmon() {
  return (
    <svg viewBox="0 0 60 38" width="100%" height="100%" focusable="false" aria-hidden="true">
      {/* riz */}
      <rect x="4" y="15" width="52" height="20" rx="10" fill="#fffdf7" stroke="#e6dcc8" strokeWidth="1.6" />
      <ellipse cx="14" cy="27" rx="2.2" ry="1.2" fill="#efe7d6" />
      <ellipse cx="44" cy="29" rx="2.2" ry="1.2" fill="#efe7d6" />
      <ellipse cx="38" cy="25" rx="1.8" ry="1" fill="#efe7d6" />
      {/* saumon */}
      <path d="M2 18C2 8 14 4 30 4s28 4 28 14c0 5-8 3-28 3S2 23 2 18Z" fill="#ff8f70" stroke="#f0704f" strokeWidth="1.2" />
      <path d="M9 11c6-3 12-3.6 18-3.2M33 7.8c7 0 13 1.4 17 4M12 16c8-2 17-2.4 26-.6" fill="none" stroke="#ffc9b5" strokeWidth="1.8" strokeLinecap="round" />
      {/* bande de nori */}
      <rect x="26.5" y="2.5" width="7" height="33" rx="2" fill="#34483d" />
      <rect x="28" y="3.5" width="1.6" height="31" rx=".8" fill="#4d6a5a" opacity=".7" />
    </svg>
  );
}

function Maki() {
  return (
    <svg viewBox="0 0 40 40" width="100%" height="100%" focusable="false" aria-hidden="true">
      <circle cx="20" cy="20" r="17" fill="#2c3d34" />
      <circle cx="20" cy="20" r="13.5" fill="#fffdf7" stroke="#e6dcc8" strokeWidth="1" />
      <circle cx="20" cy="20" r="6.2" fill="#ff8f70" />
      <circle cx="18" cy="18.4" r="2" fill="#ffc9b5" />
      <circle cx="24.5" cy="23" r="1.4" fill="#7fbf6a" />
    </svg>
  );
}

function Tamago() {
  return (
    <svg viewBox="0 0 60 38" width="100%" height="100%" focusable="false" aria-hidden="true">
      <rect x="4" y="16" width="52" height="19" rx="9.5" fill="#fffdf7" stroke="#e6dcc8" strokeWidth="1.6" />
      <rect x="2.5" y="5" width="55" height="17" rx="5" fill="#ffd86b" stroke="#f0b93f" strokeWidth="1.2" />
      <path d="M8 11h44M8 16h44" fill="none" stroke="#ffe9a6" strokeWidth="1.6" strokeLinecap="round" />
      <rect x="26.5" y="3.5" width="7" height="32" rx="2" fill="#34483d" />
    </svg>
  );
}

function Spark({ kind }: { kind: "star" | "heart" }) {
  return (
    <svg viewBox="0 0 12 12" width="100%" height="100%" focusable="false" aria-hidden="true">
      {kind === "star"
        ? <path d="M6 0l1.6 4.4L12 6 7.6 7.6 6 12 4.4 7.6 0 6l4.4-1.6Z" fill="#ffc83d" />
        : <path d="M6 11C1 7.4.4 4.6 1.6 2.9 3 1 5.2 1.6 6 3.2 6.8 1.6 9 1 10.4 2.9 11.6 4.6 11 7.4 6 11Z" fill="#ff7b9c" />}
    </svg>
  );
}

export default function KirbySushi({ className = "" }: { className?: string }) {
  return (
    <div className={`kirby-feast ${className}`} aria-hidden="true">
      <span className="kirby-feast-kirby">
        <Image src="/home/kirby/eat-idle.webp" alt="" width={248} height={238} unoptimized loading="eager" className="kirby-feast-pose kirby-feast-pose-idle" />
        <Image src="/home/kirby/eat-open.webp" alt="" width={248} height={238} unoptimized loading="eager" className="kirby-feast-pose kirby-feast-pose-open" />
        <Image src="/home/kirby/eat-happy.webp" alt="" width={248} height={238} unoptimized loading="eager" className="kirby-feast-pose kirby-feast-pose-happy" />
      </span>
      <span className="kirby-feast-plate" />
      <span className="kirby-feast-ring kirby-feast-ring-1" />
      <span className="kirby-feast-ring kirby-feast-ring-2" />
      <span className="kirby-feast-ring kirby-feast-ring-3" />
      <span className="kirby-feast-wind kirby-feast-wind-1" />
      <span className="kirby-feast-wind kirby-feast-wind-2" />
      <span className="kirby-feast-wind kirby-feast-wind-3" />
      <span className="kirby-feast-sushi kirby-feast-sushi-1"><Salmon /></span>
      <span className="kirby-feast-sushi kirby-feast-sushi-2"><Maki /></span>
      <span className="kirby-feast-sushi kirby-feast-sushi-3"><Tamago /></span>
      <span className="kirby-feast-spark kirby-feast-spark-1"><Spark kind="heart" /></span>
      <span className="kirby-feast-spark kirby-feast-spark-2"><Spark kind="star" /></span>
      <span className="kirby-feast-spark kirby-feast-spark-3"><Spark kind="heart" /></span>
    </div>
  );
}
