// Une couleur par ville, attribuée dans l'ordre du voyage : la même dans la frise et sur les journées.
const PALETTE = [
  { bg: "#ffe0e8", fg: "#8a2b4a" }, { bg: "#dbe9ff", fg: "#1f4a8a" }, { bg: "#fff0c9", fg: "#74540a" }, { bg: "#d9f1e2", fg: "#1f5a3a" },
  { bg: "#e8e0ff", fg: "#4a3a8a" }, { bg: "#ffe4cf", fg: "#85450f" }, { bg: "#d2f1f0", fg: "#12606a" },
];
const NONE = { bg: "#f1ece6", fg: "#5b5148" };

export function cityColors(cities: (string | null)[]) {
  const known = [...new Set(cities.filter(Boolean))] as string[];
  return (city: string | null) => (city && known.includes(city) ? PALETTE[known.indexOf(city) % PALETTE.length] : NONE);
}
