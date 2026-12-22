"use client";
import { useEffect, useRef } from "react";
import type { cityColors } from "@/lib/cityColors";

type Day = { id: string; day_date: string; city: string | null };

// Choix de la journée montrée sur la carte ; mêmes pastilles que la frise du programme.
export default function DayPicker({ days, value, today, colorOf, onPick }: {
  days: Day[]; value: string; today: string; colorOf: ReturnType<typeof cityColors>; onPick: (id: string) => void;
}) {
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const box = row.current, chip = box?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (box && chip) box.scrollTo({ left: chip.offsetLeft - (box.clientWidth - chip.offsetWidth) / 2, behavior: "smooth" });
  }, [value, days.length]);
  return (
    <div className="day-strip map-days" role="group" aria-label="Journée à montrer">
      <div ref={row} className="day-strip-row">
        <button type="button" aria-pressed={value === ""} onClick={() => onPick("")} style={{ background: "#fff", color: "#7b2742" }}>
          <span>Voyage</span><strong>Tout</strong><span>{days.length} jours</span>
        </button>
        {days.map((d, n) => {
          const c = colorOf(d.city);
          return (
            <button key={d.id} type="button" aria-pressed={value === d.id} onClick={() => onPick(d.id)} style={{ background: c.bg, color: c.fg }}>
              <span>{today === d.day_date ? "Aujourd'hui" : `Jour ${n + 1}`}</span>
              <strong>{new Date(d.day_date + "T00:00:00").toLocaleDateString("fr-FR", { weekday: "short", day: "numeric" })}</strong>
              <span>{d.city ?? "Libre"}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
