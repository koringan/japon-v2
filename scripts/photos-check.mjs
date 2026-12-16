// Vérifie la recherche automatique de photos contre les VRAIES API Wikimedia (réseau nécessaire) :
//   npm run test:photos
//   npm run test:photos -- "Pokémon Center Tokyo DX | Nihonbashi | Tokyo" "Fushimi Inari | | Kyoto"
// Format d'un lieu : « nom | quartier | ville » (quartier et ville facultatifs).
// Affiche pour chaque lieu ce qui est trouvé (lieu, quartier ou ville), la source et le crédit.
// Si des lieux restent sans photo ou si une photo est fausse, copie la sortie dans la conversation.
import { findPlaceImages } from "../lib/placeImages.ts";

const store = new Map();
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) };

const DEFAULTS = [
  "Senso-ji | Asakusa | Tokyo",
  "Pokémon Center Tokyo DX | Nihonbashi | Tokyo",
  "Quartier vintage de Shimokitazawa | Shimokitazawa | Tokyo",
  "Tokyo Tower | Shiba-koen | Tokyo",
  "Shibuya Sky | Shibuya | Tokyo",
  "teamLab Planets | Toyosu | Tokyo",
  "Fushimi Inari | | Kyoto",
  "Palais impérial de Kyoto | | Kyoto",
  "Dotonbori | Namba | Osaka",
  "Château d'Osaka | | Osaka",
];
const places = (process.argv.slice(2).length ? process.argv.slice(2) : DEFAULTS).map((s) => s.split("|").map((p) => p.trim()));

// 1) Les API sont-elles joignables ? (sinon la recherche renvoie « aucune photo » sans le dire)
let reachable = true;
for (const host of ["commons.wikimedia.org", "en.wikipedia.org", "fr.wikipedia.org", "ja.wikipedia.org"]) {
  try {
    const r = await fetch(`https://${host}/w/api.php?action=query&meta=siteinfo&format=json&origin=*`);
    console.log(`${r.ok ? "OK   " : "ÉCHEC"} ${host} : HTTP ${r.status}`);
    if (!r.ok) reachable = false;
  } catch (e) {
    console.log(`ÉCHEC ${host} : ${e.message}`);
    reachable = false;
  }
}
if (!reachable) {
  console.error("\nAu moins une API Wikimedia est injoignable d'ici : les résultats ci-dessous ne seraient pas fiables.");
  process.exit(2);
}

// 2) Un lieu après l'autre : résultats lisibles et temps de réponse
let withPhoto = 0, exact = 0;
for (const [name, area, city] of places) {
  const t0 = Date.now();
  const res = await findPlaceImages(name, area || null, city || null);
  const ms = Date.now() - t0;
  const first = res[0];
  if (first) withPhoto++;
  if (first && (first.kind ?? "place") === "place") exact++;
  console.log(`\n${first ? ((first.kind ?? "place") === "place" ? "PHOTO " : "REPLI ") : "AUCUNE"} ${name}${area ? " · " + area : ""}${city ? " · " + city : ""}  (${ms} ms)`);
  for (const r of res.slice(0, 2)) {
    console.log(`   ${r.kind ?? "place"}${r.label ? " (" + r.label + ")" : ""} — ${r.url}`);
    console.log(`   crédit : ${r.credit || "?"} · ${r.license || "?"} · ${r.page}`);
  }
}
console.log(`\n${withPhoto}/${places.length} lieux avec une image (${exact} du lieu lui-même, ${withPhoto - exact} en repli quartier/ville).`);
process.exit(withPhoto === 0 ? 1 : 0);
