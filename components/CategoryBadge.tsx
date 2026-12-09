import { Landmark, UtensilsCrossed, ShoppingBag, TreePine, Ticket, Frame, Castle, Sparkles, Moon, Mountain, Coffee, type LucideIcon } from "lucide-react";

// Une couleur pastel et une icône par catégorie.
const CATS: Record<string, { bg: string; fg: string; Icon: LucideIcon }> = {
  culture: { bg: "#ffd6e0", fg: "#8a2b4a", Icon: Landmark },
  gastronomie: { bg: "#ffe3c9", fg: "#8a4a12", Icon: UtensilsCrossed },
  shopping: { bg: "#e6dcff", fg: "#4a3a8a", Icon: ShoppingBag },
  nature: { bg: "#d6f0e0", fg: "#1f5a3a", Icon: TreePine },
  loisirs: { bg: "#d6e6ff", fg: "#1f4a8a", Icon: Ticket },
  musees: { bg: "#fff2c2", fg: "#7a5a0a", Icon: Frame },
  monuments: { bg: "#ffd9d0", fg: "#8a3a2a", Icon: Castle },
  insolite: { bg: "#cdf1f0", fg: "#12606a", Icon: Sparkles },
  nocturne: { bg: "#d9dcf5", fg: "#2b3a67", Icon: Moon },
  excursions: { bg: "#e3ecd0", fg: "#4a5f1f", Icon: Mountain },
};
const NEUTRAL = { bg: "#efe8d8", fg: "#6b5d45", Icon: Coffee };

export const catStyle = (c?: string | null) => (c && CATS[c]) || NEUTRAL;

export function CategoryBadge({ category, size = 44 }: { category?: string | null; size?: number }) {
  const { bg, fg, Icon } = catStyle(category);
  return (
    <span aria-hidden className="grid shrink-0 place-items-center rounded-full" style={{ width: size, height: size, background: bg, color: fg }}>
      <Icon size={Math.round(size * 0.5)} />
    </span>
  );
}
