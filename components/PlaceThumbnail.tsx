"use client";

import { useEffect, useState } from "react";
import { ImageOff } from "lucide-react";
import { CategoryBadge } from "@/components/CategoryBadge";

type PlaceImage = { url: string; page: string; credit: string; license: string };
type CommonsPage = {
  title: string;
  imageinfo?: Array<{
    thumburl?: string; url?: string; descriptionurl?: string;
    extmetadata?: {
      Artist?: { value?: string };
      LicenseShortName?: { value?: string };
      ImageDescription?: { value?: string };
    };
  }>;
};

const imageCache = new Map<string, PlaceImage | null>();
const pendingImages = new Map<string, Promise<PlaceImage | null>>();
const STOP_WORDS = new Set([
  "the", "of", "and", "in", "at", "on", "to", "for", "de", "du", "des", "la", "le", "les",
  "japan", "japon", "japanese", "tokyo", "kyoto", "osaka", "japan", "prefecture", "city",
  "station", "district", "near", "view", "photo", "image",
]);

function tokens(value: string) {
  return value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word.length > 2 && !STOP_WORDS.has(word));
}

function scoreCandidate(page: CommonsPage, name: string, place?: string | null, city?: string | null) {
  const info = page.imageinfo?.[0];
  const searchable = [page.title, info?.extmetadata?.ImageDescription?.value ?? ""].join(" ");
  const found = new Set(tokens(searchable));
  const nameWords = [...new Set(tokens(name))];
  const placeWords = [...new Set(tokens(place ?? ""))];
  const cityWords = [...new Set(tokens(city ?? ""))];
  if (!nameWords.length) return -1;

  const nameMatches = nameWords.filter((word) => found.has(word)).length;
  const nameCoverage = nameMatches / nameWords.length;
  // Le nom de l'activité est prioritaire : la ville seule ne suffit jamais à valider une photo.
  const minimumCoverage = nameWords.length === 1 ? 1 : 0.5;
  if (nameCoverage < minimumCoverage) return -1;

  const placeMatches = placeWords.filter((word) => found.has(word)).length;
  const cityMatches = cityWords.filter((word) => found.has(word)).length;
  return nameMatches * 10 + placeMatches * 3 + cityMatches;
}

function cleanHtml(value: string) {
  return value.replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/&#\d+;/g, " ")
    .replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
}

async function searchCommons(query: string, name: string, place?: string | null, city?: string | null) {
  const params = new URLSearchParams({
    action: "query", generator: "search", gsrsearch: query, gsrnamespace: "6",
    gsrlimit: "20", prop: "imageinfo", iiprop: "url|extmetadata", iiurlwidth: "640",
    format: "json", origin: "*",
  });
  const response = await fetch(`https://commons.wikimedia.org/w/api.php?${params.toString()}`);
  if (!response.ok) return null;
  const data = await response.json();
  const pages = Object.values(data?.query?.pages ?? {}) as CommonsPage[];
  const ranked = pages
    .filter((page) => /\.(jpe?g|png|webp)$/i.test(page.title))
    .filter((page) => !/(map|logo|icon|flag|diagram|chart|symbol|coat.of.arms|screenshot)/i.test(page.title))
    .map((page) => ({ page, score: scoreCandidate(page, name, place, city) }))
    .filter((candidate) => candidate.score >= 0)
    .sort((a, b) => b.score - a.score);

  for (const candidate of ranked) {
    const info = candidate.page.imageinfo?.[0];
    const url = info?.thumburl ?? info?.url;
    if (!url || !info?.descriptionurl) continue;
    return {
      url, page: info.descriptionurl,
      credit: cleanHtml(info.extmetadata?.Artist?.value ?? "Wikimedia Commons") || "Wikimedia Commons",
      license: cleanHtml(info.extmetadata?.LicenseShortName?.value ?? "Licence sur Wikimedia Commons"),
    } satisfies PlaceImage;
  }
  return null;
}

async function findPlaceImage(name: string, place?: string | null, city?: string | null) {
  const key = [name, place, city].filter(Boolean).join("|").toLowerCase();
  if (imageCache.has(key)) return imageCache.get(key) ?? null;
  const pending = pendingImages.get(key);
  if (pending) return pending;

  const exactName = `filetype:bitmap "${name}"`;
  const queries = [
    [exactName, city].filter(Boolean).join(" "),
    [exactName, place, city].filter(Boolean).join(" "),
    [`filetype:bitmap "${name}" Japan`, place].filter(Boolean).join(" "),
  ];
  const request = (async () => {
    for (const query of [...new Set(queries)]) {
      try {
        const image = await searchCommons(query, name, place, city);
        if (image) return image;
      } catch {
        // Une requête Commons peut échouer : on tente la formulation suivante.
      }
    }
    return null;
  })().then((image) => {
    imageCache.set(key, image);
    pendingImages.delete(key);
    return image;
  });
  pendingImages.set(key, request);
  return request;
}

export default function PlaceThumbnail({
  name, place, city, category, size = 76,
}: {
  name: string; place?: string | null; city?: string | null; category: string; size?: number;
}) {
  const [image, setImage] = useState<PlaceImage | null>(null);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setImage(null);
    setFailed(false);
    setLoading(true);
    findPlaceImage(name, place, city).then((result) => {
      if (!active) return;
      setImage(result);
      setLoading(false);
    });
    return () => { active = false; };
  }, [name, place, city]);

  const hasImage = image && !failed;
  return (
    <div className="shrink-0" style={{ width: size }}>
      <div className="relative overflow-hidden rounded-xl border border-stone-200 bg-[#f8e9e9]" style={{ width: size, height: size }}>
        {hasImage ? (
          <a href={image.page} target="_blank" rel="noopener noreferrer"
            title={`Crédit : ${image.credit} · Licence : ${image.license}`}
            aria-label={`Voir la photo de ${name} et ses crédits`}>
            <img src={image.url} alt={`Photo de ${name}`} loading="lazy"
              onError={() => setFailed(true)} className="h-full w-full object-cover" />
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
      {hasImage && (
        <a href={image.page} target="_blank" rel="noopener noreferrer"
          title={`Crédit : ${image.credit} · Licence : ${image.license}`}
          className="mt-1 block truncate text-[9px] text-stone-500 underline decoration-dotted">
          © {image.credit}
        </a>
      )}
    </div>
  );
}
