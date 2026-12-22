import { createRoot } from "react-dom/client";
import { Footprints, Train } from "lucide-react";
import { catStyle } from "@/components/CategoryBadge";
import type { MapMarker } from "./types";

function Pin({ color, category, step, faded, selected, poi, leg, label }: MapMarker) {
  if (leg) return <div className="leg-tag" data-selected={Boolean(selected)} style={{ color }}>{leg === "walk" ? <Footprints size={13} /> : <Train size={13} />}{label}</div>;
  const { bg, fg, Icon } = catStyle(category);
  if (poi) return <div className="poi-pin" data-selected={Boolean(selected)} title={label} style={{ color: fg, background: bg }}><Icon size={14} /></div>;
  return (
    <div className="trip-pin" data-step={Boolean(step)} data-faded={Boolean(faded && !selected)} data-selected={Boolean(selected)} title={label}>
      <svg viewBox="0 0 36 46" width="36" height="46" aria-hidden="true">
        <path d="M18 1C8.6 1 1 8.5 1 17.8 1 30 18 45 18 45s17-15 17-27.2C35 8.5 27.4 1 18 1Z" fill={color} stroke="#fff" strokeWidth="2" />
      </svg>
      {step ? (
        <>
          <strong style={{ fontSize: step.length > 2 ? 11 : 16 }}>{step}</strong>
          <i style={{ background: bg, color: fg }}><Icon size={11} /></i>
        </>
      ) : <b style={{ background: bg, color: fg }}><Icon size={15} /></b>}
    </div>
  );
}

// Repère dessiné par React dans un élément que la carte (Google ou MapLibre) déplace elle-même.
export function createPin(marker: MapMarker) {
  const el = document.createElement("div");
  const root = createRoot(el);
  const draw = (m: MapMarker) => root.render(<Pin {...m} />);
  draw(marker);
  // Différé : React refuse de démonter une racine pendant qu'il affiche la page.
  return { el, draw, destroy: () => { setTimeout(() => root.unmount(), 0); } };
}
export type PinHandle = ReturnType<typeof createPin>;

export function createMeDot() {
  const el = document.createElement("div");
  el.className = "me-dot";
  el.setAttribute("role", "img");
  el.setAttribute("aria-label", "Ta position");
  return el;
}
// Ordre d'empilement : le repère choisi, les étapes du jour, les autres envies, puis les lieux alentour.
export const pinZ = (m: MapMarker) => (m.selected ? 5 : m.step ? 4 : m.leg ? 2 : m.poi ? 2 : 3);
