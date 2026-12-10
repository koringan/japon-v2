"use client";

import Link from "next/link";
import ToriiMark from "@/components/ToriiMark";

function SiteHeaderContent() {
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
      <SiteHeaderContent />
    </header>
  );
}
