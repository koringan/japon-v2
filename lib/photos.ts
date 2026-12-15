// Illustrations de la maquette, utilisées quand le nom d'une envie correspond ; sinon on garde la vignette dessinée.
const PHOTOS: [RegExp, string][] = [
  [/tokyo tower|tour de tokyo/i, "/home/place-tokyo-tower.jpg"],
  [/senso/i, "/home/place-sensoji.jpg"],
  [/fuji/i, "/home/place-fuji.jpg"],
];

export function photoFor(...parts: (string | null | undefined)[]) {
  const text = parts.filter(Boolean).join(" ");
  return PHOTOS.find(([re]) => re.test(text))?.[1] ?? null;
}

export function dateRange(start?: string | null, end?: string | null) {
  if (!start) return "Dates à définir";
  const a = new Date(start + "T00:00:00");
  const b = end ? new Date(end + "T00:00:00") : null;
  const f = (d: Date, o: Intl.DateTimeFormatOptions) => d.toLocaleDateString("fr-FR", o);
  const full: Intl.DateTimeFormatOptions = { day: "numeric", month: "long", year: "numeric" };
  if (!b) return `À partir du ${f(a, full)}`;
  if (a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth()) return `Du ${a.getDate()} au ${f(b, full)}`;
  if (a.getFullYear() === b.getFullYear()) return `Du ${f(a, { day: "numeric", month: "long" })} au ${f(b, full)}`;
  return `Du ${f(a, full)} au ${f(b, full)}`;
}
