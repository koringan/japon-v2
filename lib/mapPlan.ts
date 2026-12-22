// Calculs de la carte (sans réseau ni React), testés par scripts/test-map.mjs. Toutes les distances sont à vol d'oiseau.
export type Point = { lat: number; lon: number };

export function meters(a: Point, b: Point) {
  const rad = (x: number) => (x * Math.PI) / 180;
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lon - a.lon) / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(h));
}

export const pathMeters = (pts: Point[]) => pts.reduce((s, p, i) => (i ? s + meters(pts[i - 1], p) : 0), 0);

export const distanceLabel = (m: number) =>
  m < 1000 ? `${Math.max(10, Math.round(m / 10) * 10)} m` : `${(m / 1000).toLocaleString("fr-FR", { maximumFractionDigits: m < 10_000 ? 1 : 0 })} km`;

// Étape d'une journée, dans l'ordre. `at` absent : pas de position. `fixed` : ne change pas de place (repas, soirée, temps libre).
export type Stop = { at?: Point; fixed: boolean };

const MAX_FREE = 7; // 5 040 ordres au plus : instantané, même sur un téléphone.
const MIN_GAIN_M = 2000;
const MIN_GAIN = 0.25;

// Meilleur ordre des étapes déplaçables, les autres gardant leur place. null si le gain ne vaut pas la peine
// (moins de 2 km ou de 25 %) ou si la journée ne s'y prête pas.
export function betterOrder(stops: Stop[]): { order: number[]; before: number; after: number } | null {
  const free = stops.flatMap((s, i) => (!s.fixed && s.at ? [i] : []));
  if (free.length < 2 || free.length > MAX_FREE) return null;
  const length = (order: number[]) => pathMeters(order.flatMap((i) => stops[i].at ?? []));
  const start = stops.map((_, i) => i);
  const before = length(start);
  let best = start, after = before;
  const visit = (left: number[], done: number[]) => {
    if (left.length === 0) {
      const order = [...start];
      free.forEach((slot, k) => { order[slot] = done[k]; });
      const m = length(order);
      if (m < after - 1) { best = order; after = m; }
      return;
    }
    left.forEach((x, k) => visit([...left.slice(0, k), ...left.slice(k + 1)], [...done, x]));
  };
  visit(free, []);
  return before - after >= MIN_GAIN_M && (before - after) / before >= MIN_GAIN ? { order: best, before, after } : null;
}

// Envies pas encore au programme, avec l'étape la plus proche, de la plus proche à la plus lointaine.
export function forgottenNear<W extends { id: string }, S>(
  wishes: W[], stops: { ref: S; at: Point }[], posOf: (id: string) => Point | undefined, max = 1500,
): { wish: W; near: S; m: number }[] {
  return wishes.flatMap((wish) => {
    const at = posOf(wish.id);
    if (!at || stops.length === 0) return [];
    const best = stops.map((s) => ({ wish, near: s.ref, m: meters(at, s.at) })).reduce((a, b) => (b.m < a.m ? b : a));
    return best.m <= max ? [best] : [];
  }).sort((a, b) => a.m - b.m);
}

// Trait courbe entre deux lieux éloignés : se distingue d'un vrai chemin, et l'aller ne recouvre pas le retour.
export function arc(a: Point, b: Point, bend = 0.16, n = 28): Point[] {
  const k = Math.cos((((a.lat + b.lat) / 2) * Math.PI) / 180); // un degré de longitude est plus court qu'un degré de latitude
  const dx = (b.lon - a.lon) * k, dy = b.lat - a.lat;
  const cx = ((a.lon + b.lon) / 2) - (dy * bend * 2) / k, cy = (a.lat + b.lat) / 2 + dx * bend * 2;
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n, u = 1 - t;
    return { lat: u * u * a.lat + 2 * u * t * cy + t * t * b.lat, lon: u * u * a.lon + 2 * u * t * cx + t * t * b.lon };
  });
}

// Point à mi-chemin d'un tracé, en distance parcourue : c'est là qu'on écrit la durée.
export function midpoint(pts: Point[]): Point {
  let left = pathMeters(pts) / 2;
  for (let i = 1; i < pts.length; i++) {
    const m = meters(pts[i - 1], pts[i]);
    if (m >= left && m > 0) {
      const t = left / m;
      return { lat: pts[i - 1].lat + (pts[i].lat - pts[i - 1].lat) * t, lon: pts[i - 1].lon + (pts[i].lon - pts[i - 1].lon) * t };
    }
    left -= m;
  }
  return pts[pts.length - 1];
}
