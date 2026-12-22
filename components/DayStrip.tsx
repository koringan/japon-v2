"use client";
import { useEffect, useRef, useState } from "react";
import { isoToday } from "@/lib/today";
import { cityColors } from "@/lib/cityColors";

export const dayAnchor = (date: string) => `jour-${date}`;

// Frise des jours : reste en haut de l'écran, un appui mène à la journée, la journée affichée est mise en avant.
export default function DayStrip({ days }: { days: { id: string; day_date: string; city: string | null }[] }) {
  const bar = useRef<HTMLElement>(null);
  const [active, setActive] = useState("");
  const [today] = useState(() => isoToday(new Date()));
  const dates = days.map((d) => d.day_date).join();
  const color = cityColors(days.map((d) => d.city));

  useEffect(() => {
    const list = dates.split(",");
    let frame = 0;
    const read = () => {
      frame = 0;
      // Dernière journée dont le haut est passé sous la frise.
      const line = (bar.current?.getBoundingClientRect().bottom ?? 0) + 80;
      let cur = "";
      for (const d of list) {
        const el = document.getElementById(dayAnchor(d));
        if (el && el.getBoundingClientRect().top <= line) cur = d;
      }
      // Tout en bas de la page, une dernière journée trop courte n'atteint jamais le haut : on la désigne quand même.
      const page = document.documentElement;
      const last = document.getElementById(dayAnchor(list[list.length - 1]));
      if (cur && last && window.innerHeight + window.scrollY >= page.scrollHeight - 4) cur = list[list.length - 1];
      setActive(cur);
    };
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(read); };
    read();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => { cancelAnimationFrame(frame); window.removeEventListener("scroll", onScroll); window.removeEventListener("resize", onScroll); };
  }, [dates]);

  // Garde la pastille active visible, sans faire défiler la page elle-même.
  useEffect(() => {
    const box = bar.current?.firstElementChild as HTMLElement | null;
    const chip = box?.querySelector<HTMLElement>('[aria-current="true"]');
    if (box && chip) box.scrollTo({ left: chip.offsetLeft - (box.clientWidth - chip.offsetWidth) / 2, behavior: "smooth" });
  }, [active]);

  return (
    <nav ref={bar} className="day-strip" aria-label="Jours du programme">
      <div className="day-strip-row">
        {days.map((d, n) => {
          const c = color(d.city);
          return (
            <a key={d.id} href={`#${dayAnchor(d.day_date)}`} aria-current={active === d.day_date ? "true" : undefined} data-today={today === d.day_date}
              style={{ background: c.bg, color: c.fg }}>
              <span>{today === d.day_date ? "Aujourd'hui" : `Jour ${n + 1}`}</span>
              <strong>{new Date(d.day_date + "T00:00:00").toLocaleDateString("fr-FR", { weekday: "short", day: "numeric" })}</strong>
              <span>{d.city ?? "Libre"}</span>
            </a>
          );
        })}
      </div>
    </nav>
  );
}
