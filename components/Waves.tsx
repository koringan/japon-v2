// Séparateur en vagues : « back » et « front » sont des classes Tailwind de remplissage (ex. fill-stone-50).
export default function Waves({ front, back, className = "" }: { front: string; back: string; className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 1440 90" preserveAspectRatio="none" className={`block h-12 w-full sm:h-16 ${className}`}>
      <path className={back} d="M0 50 C 140 15 280 15 420 50 S 700 85 840 50 S 1120 15 1260 50 S 1400 70 1440 55 V90 H0Z" />
      <path className={front} d="M0 62 C 120 38 240 38 360 62 S 600 86 720 62 S 960 38 1080 62 S 1320 86 1440 62 V90 H0Z" />
    </svg>
  );
}
