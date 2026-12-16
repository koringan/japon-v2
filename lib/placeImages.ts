// Recherche automatique et gratuite de photos d'un lieu, côté navigateur (Wikimedia autorise les appels directs).
// Ordre : 1) Wikimedia Commons (photos nommées d'après le lieu), 2) Wikipédia (image de l'article du lieu, en français,
// anglais ou japonais), 3) à défaut, photo du quartier puis de la ville, signalée comme telle (jamais présentée comme le lieu).
// Les résultats sont gardés dans le navigateur (localStorage) : une photo trouvée n'est pas recherchée deux fois.

export type PlaceImage = {
  url: string; page: string; credit: string; license: string; google?: boolean;
  // « place » : le lieu lui-même ; « area » : son quartier ; « city » : sa ville. `label` : texte affiché pour les deux derniers.
  kind?: "place" | "area" | "city"; label?: string;
};

type CommonsPage = {
  title: string;
  imageinfo?: Array<{
    thumburl?: string; url?: string; descriptionurl?: string; mime?: string; width?: number; height?: number;
    extmetadata?: {
      Artist?: { value?: string }; LicenseShortName?: { value?: string };
      ImageDescription?: { value?: string }; ObjectName?: { value?: string };
    };
  }>;
};

const STOP_WORDS = new Set([
  "the", "of", "and", "in", "at", "on", "to", "for", "de", "du", "des", "la", "le", "les",
  "japan", "japon", "japanese", "tokyo", "kyoto", "osaka", "prefecture", "city", "station",
  "district", "near", "view", "photo", "image", "file", "commons",
]);
// Pour un quartier ou une ville, « Tokyo » ou « Kyoto » sont justement le nom recherché.
const AREA_STOP = new Set(["the", "of", "and", "in", "de", "du", "des", "la", "le", "les", "japan", "japon", "prefecture", "district"]);
const AREA_OK = new Set(["ward", "city", "special", "tokyo", "kyoto", "osaka", "japan", "prefecture"]);
const BAD_FILE = /(map|logo|icon|flag|diagram|chart|symbol|coat.of.arms|screenshot|poster|drawing|illustration|交通|地図)/i;

export function normalize(value: string) {
  return value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

function tokens(value: string, stop: Set<string> = STOP_WORDS) {
  return normalize(value).split(/\s+/).filter((word) => word.length > 2 && !stop.has(word));
}

function cleanHtml(value: string) {
  return value.replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/&#\d+;/g, " ")
    .replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
}

// Part minimale des mots du nom retrouvés dans un titre pour accepter une photo.
const minCoverage = (n: number) => (n === 1 ? 1 : n >= 4 ? 0.6 : 0.67);

// Nombre de requêtes qui ont échoué (réseau coupé, service indisponible) : « rien trouvé » ne doit pas être retenu
// comme une absence de photo quand en réalité la recherche n'a pas pu se faire.
let failures = 0;
async function getJson(url: string) {
  try {
    const response = await fetch(url);
    if (!response.ok) throw new Error(String(response.status));
    return await response.json();
  } catch (e) {
    failures++;
    throw e;
  }
}

/* ---------- 1) Wikimedia Commons ---------- */

function scoreCandidate(page: CommonsPage, name: string, place?: string | null, city?: string | null) {
  const info = page.imageinfo?.[0];
  const title = normalize(page.title.replace(/^File:/i, "").replace(/\.[^.]+$/, ""));
  const description = normalize([
    info?.extmetadata?.ImageDescription?.value ?? "",
    info?.extmetadata?.ObjectName?.value ?? "",
  ].join(" "));
  const searchable = `${title} ${description}`;
  const nameNorm = normalize(name);
  const nameWords = [...new Set(tokens(name))];
  const placeWords = [...new Set(tokens(place ?? ""))];
  const cityWords = [...new Set(tokens(city ?? ""))];
  if (!nameWords.length) return -1;

  const titlePhrase = nameNorm.length >= 4 && title.includes(nameNorm);
  const descPhrase = nameNorm.length >= 4 && description.includes(nameNorm);
  const found = new Set(tokens(searchable));
  const matches = nameWords.filter((word) => found.has(word)).length;
  const coverage = matches / nameWords.length;

  // Pour les noms courts ou ambigus, une simple correspondance d'un mot ne suffit pas.
  if (!titlePhrase && !descPhrase && coverage < minCoverage(nameWords.length)) return -1;

  const placeMatches = placeWords.filter((word) => found.has(word)).length;
  const cityMatches = cityWords.filter((word) => found.has(word)).length;
  const dimensions = info?.width && info?.height ? Math.min(info.width, info.height) : 0;
  if (dimensions && (dimensions < 240 || Math.max(info!.width!, info!.height!) < 320)) return -1;

  return (titlePhrase ? 35 : 0) + (descPhrase ? 18 : 0) + matches * 9
    + placeMatches * 2 + cityMatches + Math.min(dimensions / 1000, 3);
}

async function searchCommons(query: string, name: string, place?: string | null, city?: string | null) {
  const params = new URLSearchParams({
    action: "query", generator: "search", gsrsearch: query, gsrnamespace: "6",
    gsrlimit: "30", prop: "imageinfo", iiprop: "url|extmetadata|size|mime",
    iiurlwidth: "720", format: "json", origin: "*",
  });
  const data = await getJson(`https://commons.wikimedia.org/w/api.php?${params.toString()}`);
  const pages = Object.values(data?.query?.pages ?? {}) as CommonsPage[];

  return pages
    .filter((page) => /\.(jpe?g|png|webp)$/i.test(page.title))
    .filter((page) => !BAD_FILE.test(page.title))
    .filter((page) => {
      const info = page.imageinfo?.[0];
      return info && (!info.mime || info.mime.startsWith("image/"));
    })
    .map((page) => ({ page, score: scoreCandidate(page, name, place, city) }))
    .filter((candidate) => candidate.score >= 0)
    .sort((a, b) => b.score - a.score)
    .map(({ page, score }) => {
      const info = page.imageinfo?.[0];
      const url = info?.thumburl ?? info?.url;
      if (!url || !info?.descriptionurl) return null;
      return {
        score,
        image: {
          url,
          page: info.descriptionurl,
          credit: cleanHtml(info.extmetadata?.Artist?.value ?? "Wikimedia Commons") || "Wikimedia Commons",
          license: cleanHtml(info.extmetadata?.LicenseShortName?.value ?? "Licence sur Wikimedia Commons"),
          kind: "place",
        } as PlaceImage,
      };
    })
    .filter((x): x is { score: number; image: PlaceImage } => Boolean(x));
}

async function commonsPhotos(name: string, place?: string | null, city?: string | null) {
  const exact = `"${name}"`;
  const queries = [
    [exact, place, city, "Japan"].filter(Boolean).join(" "),
    [exact, city, "Japan"].filter(Boolean).join(" "),
    [name, place, city, "Japan"].filter(Boolean).join(" "),
    [name, city, "Japan"].filter(Boolean).join(" "),
  ];
  const collected = new Map<string, { image: PlaceImage; score: number }>();
  for (const query of [...new Set(queries)]) {
    try {
      for (const { image, score } of await searchCommons(query, name, place, city)) {
        const existing = collected.get(image.url);
        if (!existing || score > existing.score) collected.set(image.url, { image, score });
      }
    } catch {
      // Une source indisponible ne doit pas empêcher les autres formulations d'être essayées.
    }
  }
  return [...collected.values()].map((item) => item.image);
}

/* ---------- 2) et 3) Wikipédia ---------- */

type WikiCandidate = {
  title: string; index: number; extract: string; lang: string;
  coords: { lat: number; lon: number } | null; file: string; thumb: string;
};

const hasJapanese = (value: string) => /[぀-ヿ㐀-鿿]/.test(value);
const inJapan = (c: { lat: number; lon: number }) => c.lat >= 20 && c.lat <= 46.5 && c.lon >= 122 && c.lon <= 154.5;

async function wikipediaSearch(lang: string, query: string): Promise<WikiCandidate[]> {
  const params = new URLSearchParams({
    action: "query", format: "json", formatversion: "2", origin: "*",
    generator: "search", gsrsearch: query, gsrnamespace: "0", gsrlimit: "5",
    prop: "pageimages|coordinates|extracts", piprop: "thumbnail|name", pithumbsize: "720", pilicense: "free", pilimit: "5",
    coprimary: "primary", exintro: "1", explaintext: "1", exsentences: "2",
  });
  const data = await getJson(`https://${lang}.wikipedia.org/w/api.php?${params.toString()}`);
  const pages = (data?.query?.pages ?? []) as Array<{
    title?: string; index?: number; extract?: string; pageimage?: string;
    thumbnail?: { source?: string }; coordinates?: Array<{ lat: number; lon: number }>;
  }>;
  return pages.flatMap((p) => {
    if (!p.title || !p.pageimage || !p.thumbnail?.source) return [];
    return [{
      title: p.title, index: p.index ?? 99, extract: p.extract ?? "", lang,
      coords: p.coordinates?.[0] ?? null, file: p.pageimage, thumb: p.thumbnail.source,
    }];
  });
}

// Note de 0 (à peine acceptable) à 100, ou -1 si l'article n'est pas le bon lieu.
function wikiScore(c: WikiCandidate, term: string, mode: "place" | "area" | "city") {
  if (BAD_FILE.test(c.file) || !/\.(jpe?g|png|webp)$/i.test(c.file)) return -1;
  const japan = c.coords ? inJapan(c.coords) : null; // null : l'article n'a pas de coordonnées
  if (japan === false) return -1; // même nom, mais ailleurs dans le monde
  if (mode !== "place" && japan !== true) return -1; // quartier et ville : coordonnées au Japon exigées
  const words = [...new Set(tokens(term, mode === "place" ? STOP_WORDS : AREA_STOP))];
  if (!words.length) return -1;
  const found = new Set(tokens(`${c.title}`, mode === "place" ? STOP_WORDS : AREA_STOP));
  const coverage = words.filter((w) => found.has(w)).length / words.length;
  const termNorm = normalize(term);
  // Le nom entier cité dans l'introduction de l'article (ex. « Meiji Jingu » dans l'article « Meiji Shrine ») suffit aussi.
  const phrase = mode === "place" && termNorm.length >= 5 && normalize(c.extract).includes(termNorm);
  if (coverage < minCoverage(words.length) && !phrase) return -1;
  if (mode === "place" && japan === null && coverage < 1 && !phrase) return -1;
  // Un quartier doit être l'article lui-même, pas un article voisin (« Shibuya Station » pour « Shibuya »).
  if (mode !== "place" && ![...found].every((w) => words.includes(w) || AREA_OK.has(w))) return -1;
  return coverage * 60 + (phrase ? 20 : 0) + (japan ? 10 : 0) - c.index;
}

async function wikipediaImage(term: string, mode: "place" | "area" | "city"): Promise<PlaceImage | null> {
  const langs = hasJapanese(term) ? ["ja", "en"] : ["en", "fr"];
  const lists = await Promise.all(langs.map((lang) => wikipediaSearch(lang, term).catch(() => [] as WikiCandidate[])));
  let best: { c: WikiCandidate; score: number } | null = null;
  for (const [order, list] of lists.entries()) {
    for (const c of list) {
      const score = wikiScore(c, term, mode) - order * 2; // à égalité, la première langue passe devant
      if (wikiScore(c, term, mode) >= 0 && (!best || score > best.score)) best = { c, score };
    }
  }
  if (!best) return null;
  const { c } = best;
  const articleUrl = `https://${c.lang}.wikipedia.org/wiki/${encodeURIComponent(c.title.replace(/ /g, "_"))}`;
  let page = articleUrl, credit = `Wikipédia (${c.title})`, license = "Image libre, voir la page de l'image";
  try {
    // Auteur et licence de l'image : ils sont sur Wikimedia Commons.
    const params = new URLSearchParams({
      action: "query", titles: `File:${c.file}`, prop: "imageinfo", iiprop: "url|extmetadata",
      format: "json", formatversion: "2", origin: "*",
    });
    const data = await getJson(`https://commons.wikimedia.org/w/api.php?${params.toString()}`);
    const info = data?.query?.pages?.[0]?.imageinfo?.[0] as NonNullable<CommonsPage["imageinfo"]>[number] | undefined;
    if (info?.descriptionurl) page = info.descriptionurl;
    const artist = cleanHtml(info?.extmetadata?.Artist?.value ?? "");
    if (artist) credit = artist;
    const lic = cleanHtml(info?.extmetadata?.LicenseShortName?.value ?? "");
    if (lic) license = lic;
  } catch {
    // Sans le détail du crédit, le lien vers l'article reste affiché (l'échec est déjà compté).
  }
  return {
    url: c.thumb, page, credit, license,
    kind: mode, label: mode === "place" ? undefined : `${mode === "area" ? "Quartier" : "Ville"} : ${c.title}`,
  };
}

// « Ikebukuro, Sunshine City » → « Ikebukuro », puis « Sunshine City » ; puis la ville.
function areaTerms(place?: string | null, city?: string | null, name?: string) {
  const parts = (place ?? "").split(/[,;|/·–—]|\s-\s|\(|\)/).map((p) => p.trim()).filter((p) => p.length > 2);
  const terms = [...new Set(parts)].filter((p) => normalize(p) !== normalize(name ?? "")).slice(0, 2);
  return { areas: terms, city: city && city.trim().length > 1 ? city.trim() : null };
}

/* ---------- Mémoire du navigateur ---------- */

const STORE = "jtp.photos.v2";
const FOUND_MS = 30 * 24 * 3600 * 1000; // une photo trouvée reste valable 30 jours
const MISS_MS = 2 * 24 * 3600 * 1000; // l'absence de photo n'est gardée que 2 jours (de nouveaux articles apparaissent)
const MAX_ENTRIES = 250;
const KEEP_IMAGES = 3;
type Stored = Record<string, { t: number; images: PlaceImage[] }>;

const memory = new Map<string, PlaceImage[]>();
const pending = new Map<string, Promise<PlaceImage[]>>();
let stored: Stored | null = null;
let saveTimer: ReturnType<typeof setTimeout> | undefined;

function readStored(): Stored {
  if (stored) return stored;
  try {
    const raw = JSON.parse(globalThis.localStorage?.getItem(STORE) ?? "{}");
    stored = raw && typeof raw === "object" ? (raw as Stored) : {};
  } catch {
    stored = {};
  }
  return stored;
}

function remember(key: string, images: PlaceImage[]) {
  memory.set(key, images);
  const s = readStored();
  s[key] = { t: Date.now(), images: images.slice(0, KEEP_IMAGES) };
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      const entries = Object.entries(s).sort((a, b) => b[1].t - a[1].t).slice(0, MAX_ENTRIES);
      globalThis.localStorage?.setItem(STORE, JSON.stringify(Object.fromEntries(entries)));
    } catch {
      // Stockage plein ou refusé : on continue sans mémoire durable.
    }
  }, 600);
}

function recall(key: string): PlaceImage[] | null {
  const hit = memory.get(key);
  if (hit) return hit;
  const e = readStored()[key];
  if (!e || !Array.isArray(e.images)) return null;
  if (Date.now() - e.t > (e.images.length ? FOUND_MS : MISS_MS)) return null;
  memory.set(key, e.images);
  return e.images;
}

/* ---------- Point d'entrée ---------- */

// Au plus 3 lieux recherchés en même temps : une page pleine d'envies ne déclenche pas une rafale de requêtes vers Wikimedia.
let running = 0;
const waiting: Array<() => void> = [];
async function oneAtATime<T>(fn: () => Promise<T>): Promise<T> {
  if (running >= 3) await new Promise<void>((resolve) => waiting.push(resolve));
  running++;
  try {
    return await fn();
  } finally {
    running--;
    waiting.shift()?.();
  }
}

export function findPlaceImages(name: string, place?: string | null, city?: string | null): Promise<PlaceImage[]> {
  const key = [name, place, city].filter(Boolean).join("|").toLowerCase();
  const known = recall(key);
  if (known) return Promise.resolve(known);
  const inFlight = pending.get(key);
  if (inFlight) return inFlight;

  const failuresBefore = failures;
  const request = oneAtATime(async () => {
    const commons = (await commonsPhotos(name, place, city)).slice(0, 8);
    if (commons.length) return commons;
    const own = await wikipediaImage(name, "place").catch(() => null);
    if (own) return [own];
    const { areas, city: cityName } = areaTerms(place, city, name);
    for (const area of areas) {
      const img = await wikipediaImage(area, "area").catch(() => null);
      if (img) return [img];
    }
    const cityImg = cityName ? await wikipediaImage(cityName, "city").catch(() => null) : null;
    return cityImg ? [cityImg] : [];
  }).then((images) => {
    // Rien trouvé alors que des requêtes ont échoué : on réessaiera au prochain affichage, sans le retenir.
    if (!images.length && failures > failuresBefore) memory.delete(key);
    else remember(key, images);
    pending.delete(key);
    return images;
  });
  pending.set(key, request);
  return request;
}
