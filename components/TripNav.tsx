"use client";
import Link from "next/link";
import { useParams, usePathname } from "next/navigation";
import { House, Heart, CalendarDays, Map as MapIcon } from "lucide-react";

const TABS = [["", "Accueil", House], ["/envies", "Envies", Heart], ["/programme", "Programme", CalendarDays], ["/carte", "Carte", MapIcon]] as const;

export default function TripNav() {
  const { id } = useParams<{ id: string }>();
  const path = usePathname();
  return (
    <nav aria-label="Navigation du voyage"
      className="trip-nav scrapbook-nav fixed inset-x-3 bottom-3 z-30 flex rounded-full border border-[#eadfc8] bg-[#fffdf8]/95 p-1 shadow-[0_5px_18px_rgba(74,66,55,.14)] backdrop-blur-md sm:static sm:mx-auto sm:mt-5 sm:max-w-xl sm:rounded-2xl sm:border-2 sm:shadow-[0_3px_0_#eadfc8]">
      {TABS.map(([suffix, name, Icon]) => {
        const href = `/trip/${id}${suffix}`;
        const on = path === href;
        return (
          <Link key={name} href={href} aria-current={on ? "page" : undefined}
            className="trip-nav-link">
            <Icon size={19} strokeWidth={on ? 2.4 : 1.8} />
            {name}
          </Link>
        );
      })}
    </nav>
  );
}
