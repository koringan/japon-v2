import Link from "next/link";

export default function SiteHeader() {
  return (
    <header className="sticky top-0 z-20 border-b border-stone-300 bg-stone-50/85 backdrop-blur">
      <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-3">
        <Link href="/" className="flex items-center gap-2.5">
          <span aria-hidden className="grid h-8 w-8 place-items-center rounded-md bg-red-800 font-serif text-lg text-white">旅</span>
          <span className="font-serif text-lg font-bold">Japan Trip Planner</span>
        </Link>
        <Link href="/#creer" className="text-sm underline-offset-4 hover:underline">Mes voyages</Link>
      </div>
    </header>
  );
}
