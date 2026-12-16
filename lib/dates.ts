const DAY = 86_400_000;
// Minuit local d'une date « AAAA-MM-JJ » : on compare des jours calendaires, pas des instants (changement d'heure, fuseau).
const day = (iso: string) => new Date(iso + "T00:00:00").getTime();

// « Départ dans 12 jours », « Jour 3 sur 15 », « Voyage terminé » ; null si le voyage n'a pas de date de départ.
export function countdownLabel(start?: string | null, end?: string | null, now: Date = new Date()) {
  if (!start) return null;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const first = day(start);
  const last = end ? day(end) : first;
  if (today < first) {
    const n = Math.round((first - today) / DAY);
    return n === 1 ? "Départ demain" : `Départ dans ${n} jours`;
  }
  if (today <= last) {
    const n = Math.round((today - first) / DAY) + 1;
    const total = Math.round((last - first) / DAY) + 1;
    return total > 1 ? `Jour ${n} sur ${total}` : "C'est aujourd'hui";
  }
  return "Voyage terminé";
}
