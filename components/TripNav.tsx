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
      className="fixed inset-x-3 bottom-3 z-10 flex rounded-full border-2 border-[#eadfc8] bg-[#fffdf8]/95 p-1 pb-[max(0.25rem,env(safe-area-inset-bottom))] shadow-[0_3px_0_#eadfc8] backdrop-blur sm:static sm:mx-auto sm:mt-4 sm:max-w-md sm:pb-1">
      {TABS.map(([suffix, name, Icon]) => {
        const href = `/trip/${id}${suffix}`;
        const on = path === href;
        return (
          <Link key={name} href={href} aria-current={on ? "page" : undefined}
            className={`flex flex-1 flex-col items-center gap-0.5 rounded-full py-2 text-xs ${on ? "bg-sakura-100 font-semibold text-red-800 shadow-inner" : "text-stone-500 hover:bg-stone-100"}`}>
            <Icon size={18} />
            {name}
          </Link>
        );
      })}
    </nav>
  );
}
