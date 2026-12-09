"use client";

import { useEffect, useState } from "react";

const imageCache = new Map<string, string | null>();
const pendingImages = new Map<string, Promise<string | null>>();

async function findPlaceImage(name: string, place?: string | null, city?: string | null) {
  const key = [name, place, city].filter(Boolean).join("|").toLowerCase();
  if (imageCache.has(key)) return imageCache.get(key) ?? null;

  const pending = pendingImages.get(key);
  if (pending) return pending;

  const query = [name, place, city, "Japan"].filter(Boolean).join(" ");
  const params = new URLSearchParams({
    action: "query",
    generator: "search",
    gsrsearch: `filetype:bitmap ${query}`,
    gsrnamespace: "6",
    gsrlimit: "1",
    prop: "imageinfo",
    iiprop: "url",
    iiurlwidth: "320",
    format: "json",
    origin: "*",
  });

  const request = fetch(`https://commons.wikimedia.org/w/api.php?${params.toString()}`)
    .then(async (response) => {
      if (!response.ok) return null;
      const data = await response.json();
      const pages = Object.values(data?.query?.pages ?? []) as Array<{
        imageinfo?: Array<{ thumburl?: string; url?: string }>;
      }>;
      return pages[0]?.imageinfo?.[0]?.thumburl ?? pages[0]?.imageinfo?.[0]?.url ?? null;
    })
    .catch(() => null)
    .then((url) => {
      imageCache.set(key, url);
      pendingImages.delete(key);
      return url;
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
  const [src, setSrc] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    findPlaceImage(name, place, city).then((url) => {
      if (active) setSrc(url);
    });
    return () => {
      active = false;
    };
  }, [name, place, city]);

  return (
    <div className="relative h-[76px] w-[76px] shrink-0 overflow-hidden rounded-xl border border-stone-200 bg-[#f8e9e9]">
      {src && !failed ? (
        <img
          src={src}
          alt={`Photo de ${name}`}
          loading="lazy"
          onError={() => setFailed(true)}
          className="h-full w-full object-cover"
        />
      ) : (
        <div className="flex h-full w-full items-center justify-center text-2xl font-semibold text-[#bd647e]" aria-label="Photo indisponible">
          旅
        </div>
      )}
    </div>
  );
}
