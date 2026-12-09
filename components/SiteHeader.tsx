import Link from "next/link";
import Kirby from "@/components/Kirby";
import ToriiMark from "@/components/ToriiMark";

export default function SiteHeader() {
  return (
    <header className="sticky top-0 z-20 border-b border-stone-300 bg-stone-50/90 backdrop-blur-md">
      <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-2.5 sm:px-6">
        <Link href="/" className="group flex min-w-0 items-center gap-2.5" aria-label="Japan Trip Planner, accueil">
          <span className="relative grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-sakura-100 ring-1 ring-sakura-300/70">
            <Kirby outfit="traveler" className="w-10 transition-transform group-hover:-rotate-6" />
          </span>
          <span className="min-w-0">
            <span className="block truncate font-serif text-base font-bold leading-tight sm:text-lg">Japan Trip Planner</span>
            <span className="hidden text-[10px] tracking-[0.16em] text-stone-500 sm:block">旅のしおり · CARNET DE VOYAGE</span>
          </span>
        </Link>
        <div className="flex items-center gap-2">
          <ToriiMark className="hidden h-9 w-10 sm:block" />
          <Link href="/#creer" className="kirby-nav-link">
            <span>Mes voyages</span>
            <span aria-hidden className="text-base leading-none">＋</span>
          </Link>
        </div>
      </div>
    </header>
  );
}
