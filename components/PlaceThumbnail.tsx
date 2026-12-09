"use client";

import { useEffect, useState } from "react";

type PlaceImage = {
  url: string;
  page: string;
  credit: string;
  license: string;
};

const imageCache = new Map<string, PlaceImage | null>();
const pendingImages = new Map<string, Promise<PlaceImage | null>>();

async function findPlaceImage(name: string, place?: string | null, city?: string | null) {
  const key = [name, place, city].filter(Boolean).join("|").toLowerCase();
  if (imageCache.has(key)) return imageCache.get(key) ?? null;

  const pending = pendingImages.get(key);
  if (pending) return pending;

  const query = [place || name, city, "Japan"].filter(Boolean).join(" ");
  const params = new URLSearchParams({
    action: "query",
    generator: "search",
    gsrsearch: `filetype:bitmap ${query}`,
    gsrnamespace: "6",
    gsrlimit: "1",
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
      const info = pages[0]?.imageinfo?.[0];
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
}: {
  name: string;
  place?: string | null;
  city?: string | null;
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

  return (
    <div className="w-[76px] shrink-0">
      <div className="relative h-[76px] w-[76px] overflow-hidden rounded-xl border border-stone-200 bg-[#f8e9e9]">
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
              className="h-[76px] w-[76px] object-cover"
            />
          </a>
        ) : (
          <div className="flex h-full w-full items-center justify-center text-2xl font-semibold text-[#bd647e]" aria-label="Photo indisponible">
            旅
          </div>
        )}
      </div>
      {image && !failed && (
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
