"use client";

import { useEffect, useRef, useState } from "react";
import { ImageOff } from "lucide-react";
import { CategoryBadge } from "@/components/CategoryBadge";
import { googlePhoto } from "@/lib/placePhotos";

type PlaceImage = { url: string; page: string; credit: string; license: string; google?: boolean };
type CommonsPage = {
  title: string;
  imageinfo?: Array<{
    thumburl?: string;
    url?: string;
    descriptionurl?: string;
    mime?: string;
    width?: number;
    height?: number;
    extmetadata?: {
      Artist?: { value?: string };
      LicenseShortName?: { value?: string };
      ImageDescription?: { value?: string };
      ObjectName?: { value?: string };
    };
  }>;
};

const imageCache = new Map<string, PlaceImage[]>();
const pendingImages = new Map<string, Promise<PlaceImage[]>>();
const STOP_WORDS = new Set([
  "the", "of", "and", "in", "at", "on", "to", "for", "de", "du", "des", "la", "le", "les",
  "japan", "japon", "japanese", "tokyo", "kyoto", "osaka", "prefecture", "city", "station",
  "district", "near", "view", "photo", "image", "file", "commons",
]);
const BAD_FILE = /(map|logo|icon|flag|diagram|chart|symbol|coat.of.arms|screenshot|poster|drawing|illustration|交通|地図)/i;

function normalize(value: string) {
  return value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

function tokens(value: string) {
  return normalize(value).split(/\s+/).filter((word) => word.length > 2 && !STOP_WORDS.has(word));
}

function cleanHtml(value: string) {
  return value.replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/&#\d+;/g, " ")
    .replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
}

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
  const minimum = nameWords.length === 1 ? 1 : Math.max(0.6, nameWords.length >= 4 ? 0.5 : 0.67);
  if (!titlePhrase && !descPhrase && coverage < minimum) return -1;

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
  const response = await fetch(`https://commons.wikimedia.org/w/api.php?${params.toString()}`);
  if (!response.ok) return [];
  const data = await response.json();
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
    .map(({ page }) => {
      const info = page.imageinfo?.[0];
      const url = info?.thumburl ?? info?.url;
      if (!url || !info?.descriptionurl) return null;
      return {
        url,
        page: info.descriptionurl,
        credit: cleanHtml(info.extmetadata?.Artist?.value ?? "Wikimedia Commons") || "Wikimedia Commons",
        license: cleanHtml(info.extmetadata?.LicenseShortName?.value ?? "Licence sur Wikimedia Commons"),
      } satisfies PlaceImage;
    })
    .filter((image): image is PlaceImage => Boolean(image));
}

async function findPlaceImages(name: string, place?: string | null, city?: string | null) {
  const key = [name, place, city].filter(Boolean).join("|").toLowerCase();
  if (imageCache.has(key)) return imageCache.get(key) ?? [];
  const pending = pendingImages.get(key);
  if (pending) return pending;

  const exact = `"${name}"`;
  const queries = [
    [exact, place, city, "Japan"].filter(Boolean).join(" "),
    [exact, city, "Japan"].filter(Boolean).join(" "),
    [name, place, city, "Japan"].filter(Boolean).join(" "),
    [name, city, "Japan"].filter(Boolean).join(" "),
  ];

  const request = (async () => {
    const collected = new Map<string, { image: PlaceImage; score: number }>();
    for (const query of [...new Set(queries)]) {
      try {
        const results = await searchCommons(query, name, place, city);
        for (const image of results) {
          const score = scoreCandidate({
            title: image.page,
            imageinfo: [{ extmetadata: { ImageDescription: { value: image.credit } } }],
          }, name, place, city);
          // La validation du nom a déjà été faite lors du classement de la requête.
          const existing = collected.get(image.url);
          if (!existing || score > existing.score) collected.set(image.url, { image, score });
        }
      } catch {
        // Une source indisponible ne doit pas empêcher les autres formulations d'être essayées.
      }
    }
    return [...collected.values()].map((item) => item.image).slice(0, 8);
  })().then((images) => {
    imageCache.set(key, images);
    pendingImages.delete(key);
    return images;
  });
  pendingImages.set(key, request);
  return request;
}

export default function PlaceThumbnail({
  name, place, city, category, size = 76, tripId, activityId,
}: {
  name: string; place?: string | null; city?: string | null; category: string; size?: number;
  // Avec ces deux champs, la photo Google Maps de l'envie est cherchée en premier (si une clé Google est configurée).
  tripId?: string; activityId?: string;
}) {
  // Les résultats sont rangés avec la clé de recherche qui les a produits : quand le nom, le lieu ou la
  // ville changent, l'état devient « en chargement » par simple comparaison, sans setState dans l'effet.
  const lookupKey = [name, place, city].join("|");
  const [result, setResult] = useState<{ key: string; images: PlaceImage[]; index: number } | null>(null);
  const current = result?.key === lookupKey ? result : null;
  const loading = current === null;
  const images = current?.images ?? [];
  const imageIndex = current?.index ?? 0;

  // Rien n'est demandé (Google est payant, Wikimedia limite le débit) tant que la vignette n'approche pas de l'écran.
  const box = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = box.current;
    if (!el || seen) return;
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) { setSeen(true); io.disconnect(); }
    }, { rootMargin: "200px" });
    io.observe(el);
    return () => io.disconnect();
  }, [seen]);

  useEffect(() => {
    if (!seen) return;
    let active = true;
    const done = (images: PlaceImage[]) => { if (active) setResult({ key: lookupKey, images, index: 0 }); };
    (async () => {
      const g = tripId && activityId ? await googlePhoto(tripId, activityId, lookupKey).catch(() => null) : null;
      if (g) {
        const author = g.authors[0]?.name;
        return done([{ url: g.uri, page: g.mapsUri, credit: author ? `${author} · Google Maps` : "Google Maps", license: "Photo Google Maps", google: true }]);
      }
      done(await findPlaceImages(name, place, city).catch(() => [] as PlaceImage[]));
    })();
    return () => { active = false; };
  }, [seen, name, place, city, lookupKey, tripId, activityId]);

  // L'adresse d'une photo Google expire : si elle ne charge plus, on passe à la recherche Wikimedia Commons.
  function imageFailed(failed: PlaceImage) {
    if (failed.google) {
      findPlaceImages(name, place, city).catch(() => [] as PlaceImage[])
        .then((fallback) => setResult((prev) => (prev && prev.key === lookupKey ? { key: lookupKey, images: fallback, index: 0 } : prev)));
    } else {
      setResult((prev) => (prev && prev.key === lookupKey ? { ...prev, index: prev.index + 1 } : prev));
    }
  }

  const image = images[imageIndex] ?? null;
  const hasImage = Boolean(image);

  return (
    <div className="shrink-0" style={{ width: size }}>
      <div ref={box} className="relative overflow-hidden rounded-xl border border-stone-200 bg-[#f8e9e9]" style={{ width: size, height: size }}>
        {image ? (
          <a href={image.page} target="_blank" rel="noopener noreferrer"
            title={`Crédit : ${image.credit} · Licence : ${image.license}`}
            aria-label={`Voir la photo de ${name} et ses crédits`}>
            {/* Photos Google Maps et Wikimedia Commons (hôtes variables) : next/image exigerait une liste de domaines. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={image.url} alt={`Photo de ${name}`} loading="lazy" referrerPolicy="no-referrer"
              onError={() => imageFailed(image)}
              className="h-full w-full object-cover" />
          </a>
        ) : (
          <div className="grid h-full w-full place-items-center" aria-label={loading ? `Recherche d'une photo de ${name}` : `Aucune photo fiable trouvée pour ${name}`}>
            {loading ? (
              <div className="h-full w-full animate-pulse bg-gradient-to-br from-[#f7dce3] via-[#fff5eb] to-[#e9e2f5]" />
            ) : (
              <div className="flex flex-col items-center gap-1">
                <CategoryBadge category={category} size={Math.round(size * 0.56)} />
                <span className="flex items-center gap-1 text-[9px] text-stone-500"><ImageOff size={10} />Photo indisponible</span>
              </div>
            )}
          </div>
        )}
      </div>
      {hasImage && image && (
        <a href={image.page} target="_blank" rel="noopener noreferrer"
          title={`Crédit : ${image.credit} · Licence : ${image.license}`}
          className="mt-1 block truncate text-[9px] text-stone-500 underline decoration-dotted">
          © {image.credit}
        </a>
      )}
    </div>
  );
}

// Adaptateur pour la nouvelle page d'accueil : conserve le moteur photo amélioré.
export function PlacePhoto({ name, place, city, category, tripId, activityId }: {
  name: string;
  place?: string | null;
  city?: string | null;
  category: string;
  tripId?: string;
  activityId?: string;
}) {
  return <PlaceThumbnail name={name} place={place} city={city} category={category} size={180} tripId={tripId} activityId={activityId} />;
}
