import { createRoot } from "react-dom/client";
import { catStyle } from "@/components/CategoryBadge";
import type { MapMarker } from "./types";

function Pin({ color, category, step, faded, popup }: MapMarker) {
  const { bg, fg, Icon } = catStyle(category);
  return (
    <div className="trip-pin" data-step={Boolean(step)} data-faded={Boolean(faded)} title={popup}>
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
// Les étapes numérotées passent devant les autres repères.
export const pinZ = (m: MapMarker) => (m.step ? 2 : 1);
