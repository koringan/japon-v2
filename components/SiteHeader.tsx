"use client";

import { Suspense } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import ToriiMark from "@/components/ToriiMark";

function SiteHeaderContent() {
  const pathname = usePathname();
  const tripId = pathname.startsWith("/trip/") ? pathname.split("/")[2] : undefined;
  const inTrip = Boolean(tripId);

  return (
    <div className="site-header-inner">
      <Link href="/" className="site-brand" aria-label="Japan Trip Planner, accueil">
        <ToriiMark className="site-brand-torii" />
        <span><strong>Japan Trip Planner</strong><small>旅のしおり · CARNET DE VOYAGE</small></span>
      </Link>
      <Link href="/" className="site-trips-link"><span className="site-people-icon">♟</span><span>Mes voyages</span><b>＋</b></Link>
    </div>
  );
}

function SiteHeaderFallback() {
  return (
    <div className="site-header-inner">
      <Link href="/" className="site-brand" aria-label="Japan Trip Planner, accueil">
        <ToriiMark className="site-brand-torii" />
        <span><strong>Japan Trip Planner</strong><small>旅のしおり · CARNET DE VOYAGE</small></span>
      </Link>
      <Link href="/" className="site-trips-link"><span className="site-people-icon">♟</span><span>Mes voyages</span><b>＋</b></Link>
    </div>
  );
}

export default function SiteHeader() {
  return (
    <header className="site-header sticky top-0 z-30 border-b border-[#f0d7d2]">
      <Suspense fallback={<SiteHeaderFallback />}>
        <SiteHeaderContent />
      </Suspense>
    </header>
  );
}
