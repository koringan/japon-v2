"use client";

import { useEffect, useState } from "react";
import { CategoryBadge } from "@/components/CategoryBadge";

type PlaceImage = {
  url: string;
  page: string;
  credit: string;
  license: string;
};

const imageCache = new Map<string, PlaceImage | null>();
const pendingImages = new Map<string, Promise<PlaceImage | null>>();
const STOP_WORDS = new Set(["the", "of", "and", "in", "at", "de", "du", "des", "la", "le", "les", "japan", "japon", "tokyo", "kyoto", "osaka"]);

function tokens(value: string) {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word.length > 2 && !STOP_WORDS.has(word));
}

function relevance(title: string, name: string, place?: string | null) {
  const wanted = [...new Set(tokens([name, place ?? ""].join(" ")))];
  const found = new Set(tokens(title));
  if (!wanted.length) return false;

  const matches = wanted.filter((word) => found.has(word)).length;
  const required = wanted.length === 1 ? 1 : Math.max(2, Math.ceil(wanted.length * 0.5));
  return matches >= required && matches / wanted.length >= 0.5;
}

async function findPlaceImage(name: string, place?: string | null, city?: string | null) {
  const key = [name, place, city].filter(Boolean).join("|").toLowerCase();
  if (imageCache.has(key)) return imageCache.get(key) ?? null;

  const pending = pendingImages.get(key);
  if (pending) return pending;

  const query = [place || name, name, city, "Japan"].filter(Boolean).join(" ");
  const params = new URLSearchParams({
    action: "query",
    generator: "search",
    gsrsearch: query,
    gsrnamespace: "6",
    gsrlimit: "8",
    prop: "imageinfo",
    iiprop: "url|extmetadata",
    iiurlwidth: "320",
    format: "json",
    origin: "*",
  });

  const request = fetch(`https://commons.wikimedia.org/w/api.php?${params.toString()}`)
    .then(async (response): Promise<PlaceImage | null> => {
      if (!response.ok) return null;
      const data = await response.json();
      const pages = Object.values(data?.query?.pages ?? []) as Array<{
        title: string;
        imageinfo?: Array<{
          thumburl?: string;
          url?: string;
          descriptionurl?: string;
          extmetadata?: {
            Artist?: { value?: string };
            LicenseShortName?: { value?: string };
          };
        }>;
      }>;

      const candidates = pages
        .filter((page) => /\.(jpe?g|png|webp)$/i.test(page.title))
        .filter((page) => !/(map|logo|icon|flag|diagram|chart|symbol|coat.of.arms)/i.test(page.title))
        .filter((page) => relevance(page.title, name, place))
        .sort((a, b) => {
          const score = (title: string) => tokens([name, place ?? ""].join(" ")).filter((word) => tokens(title).includes(word)).length;
          return score(b.title) - score(a.title);
        });

      const info = candidates[0]?.imageinfo?.[0];
      const url = info?.thumburl ?? info?.url;
      if (!url || !info?.descriptionurl) return null;

      const cleanCredit = (info.extmetadata?.Artist?.value ?? "Wikimedia Commons")
        .replace(/<[^>]*>/g, " ")
        .replace(/&nbsp;/g, " ")
        .replace(/\s+/g, " ")
        .trim();

      return {
        url,
        page: info.descriptionurl,
        credit: cleanCredit,
        license: info.extmetadata?.LicenseShortName?.value ?? "Licence sur Wikimedia Commons",
      };
    })
    .catch(() => null)
    .then((image) => {
      imageCache.set(key, image);
      pendingImages.delete(key);
      return image;
    });

  pendingImages.set(key, request);
  return request;
}

export default function PlaceThumbnail({
  name,
  place,
  city,
  category,
  compact = false,
}: {
  name: string;
  place?: string | null;
  city?: string | null;
  category: string;
  compact?: boolean;
}) {
  const [image, setImage] = useState<PlaceImage | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    setImage(null);
    setFailed(false);
    findPlaceImage(name, place, city).then((result) => {
      if (active) setImage(result);
    });
    return () => {
      active = false;
    };
  }, [name, place, city]);

  const imageSize = compact ? "h-16 w-20" : "h-[76px] w-[76px]";

  return (
    <div className={`${compact ? "w-20" : "w-[76px]"} shrink-0`}>
      <div className={`relative ${imageSize} overflow-hidden rounded-xl border border-stone-200 bg-[#f8e9e9]`}>
        {image && !failed ? (
          <a
            href={image.page}
            target="_blank"
            rel="noopener noreferrer"
            title={`Crédit : ${image.credit} · Licence : ${image.license}`}
            aria-label={`Voir la photo de ${name} et ses crédits`}
          >
            <img
              src={image.url}
              alt={`Photo de ${name}`}
              loading="lazy"
              onError={() => setFailed(true)}
              className={`${imageSize} object-cover`}
            />
          </a>
        ) : (
          <div className="grid h-full w-full place-items-center">
            <CategoryBadge category={category} size={compact ? 40 : 54} />
          </div>
        )}
      </div>
      {image && !failed && !compact && (
        <a
          href={image.page}
          target="_blank"
          rel="noopener noreferrer"
          title={`Crédit : ${image.credit} · Licence : ${image.license}`}
          className="mt-1 block truncate text-[9px] text-stone-500 underline decoration-dotted"
        >
          © {image.credit}
        </a>
      )}
    </div>
  );
}
