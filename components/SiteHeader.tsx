"use client";

import { Suspense } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { House, Star, CalendarDays, MapPin, Users, ChevronDown } from "lucide-react";
import ToriiMark from "@/components/ToriiMark";

function SiteHeaderContent() {
  const pathname = usePathname();
  const tripId = pathname.startsWith("/trip/") ? pathname.split("/")[2] : undefined;
  const inTrip = Boolean(tripId);

  return (
    <div className="site-header-inner">
      <Link href="/" className="site-brand" aria-label="Japan Trip Planner, accueil">
        <ToriiMark className="site-brand-torii" />
        <span><strong>Japan Trip Planner</strong></span>
      </Link>
      {inTrip && tripId ? (
        <nav className="site-trip-nav" aria-label="Navigation du voyage">
          <Link href={`/trip/${tripId}`} className={pathname === `/trip/${tripId}` ? "active" : ""}><House size={22} /> <span>Accueil</span></Link>
          <Link href={`/trip/${tripId}/envies`} className={pathname.includes("/envies") ? "active" : ""}><Star size={22} /> <span>Mes Envies</span></Link>
          <Link href={`/trip/${tripId}/programme`} className={pathname.includes("/programme") ? "active" : ""}><CalendarDays size={22} /> <span>Programme</span></Link>
          <Link href={`/trip/${tripId}/carte`} className={pathname.includes("/carte") ? "active" : ""}><MapPin size={22} /> <span>Carte</span></Link>
        </nav>
      ) : null}
      <Link href="/#creer" className="site-trips-link" aria-label="Mes voyages"><Users size={28} /><ChevronDown size={18} /></Link>
    </div>
  );
}

function SiteHeaderFallback() {
  return (
    <div className="site-header-inner">
      <Link href="/" className="site-brand" aria-label="Japan Trip Planner, accueil">
        <ToriiMark className="site-brand-torii" />
        <span><strong>Japan Trip Planner</strong></span>
      </Link>
      <Link href="/#creer" className="site-trips-link" aria-label="Mes voyages"><Users size={28} /><ChevronDown size={18} /></Link>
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
