"use client";

import { useEffect, useRef, useState } from "react";
import { ImageOff } from "lucide-react";
import { CategoryBadge } from "@/components/CategoryBadge";
import { googlePhoto } from "@/lib/placePhotos";
import { findPlaceImages, type PlaceImage } from "@/lib/placeImages";

export default function PlaceThumbnail({
  name, place, city, category, size = 76, tripId, activityId, fill = false, creditLink = false,
}: {
  name: string; place?: string | null; city?: string | null; category: string; size?: number;
  // Avec ces deux champs, la photo Google Maps de l'envie est cherchée en premier (si une clé Google est configurée).
  tripId?: string; activityId?: string;
  // Remplit son cadre, sans lien (la vignette est déjà dans un lien) : le crédit s'affiche sur la photo.
  fill?: boolean;
  // Avec `fill` : le crédit devient un lien vers la source (impossible quand la vignette est déjà dans un lien ou un bouton).
  creditLink?: boolean;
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

  // L'adresse d'une photo Google expire : si elle ne charge plus, on passe à la recherche Wikimedia (Commons, Wikipédia).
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

  if (fill) {
    return (
      <div ref={box} className="relative h-full w-full bg-[#f8e9e9]">
        {image ? (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={image.url} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => imageFailed(image)} className="h-full w-full object-cover" />
            <span className="absolute inset-x-0 bottom-0 truncate bg-black/60 px-1.5 py-px text-[9px] leading-tight text-white" title={`Crédit : ${image.credit} · Licence : ${image.license}`}>
              {image.kind === "area" ? "Quartier · " : image.kind === "city" ? "Ville · " : ""}© {creditLink
                ? <a href={image.page} target="_blank" rel="noopener noreferrer" className="underline">{image.credit} · {image.license}</a> : image.credit}
            </span>
          </>
        ) : loading ? (
          <div className="h-full w-full animate-pulse bg-gradient-to-br from-[#f7dce3] via-[#fff5eb] to-[#e9e2f5]" />
        ) : (
          <div className="grid h-full w-full place-items-center"><CategoryBadge category={category} size={56} /></div>
        )}
      </div>
    );
  }

  return (
    <div className="shrink-0" style={{ width: size }}>
      <div ref={box} className="relative overflow-hidden rounded-xl border border-stone-200 bg-[#f8e9e9]" style={{ width: size, height: size }}>
        {image ? (
          <a href={image.page} target="_blank" rel="noopener noreferrer"
            title={`${image.label ? `${image.label} (pas une photo du lieu lui-même) · ` : ""}Crédit : ${image.credit} · Licence : ${image.license}`}
            aria-label={image.label ? `Photo du lieu proche : ${image.label}, et ses crédits` : `Voir la photo de ${name} et ses crédits`}>
            {/* Photos Google Maps et Wikimedia Commons (hôtes variables) : next/image exigerait une liste de domaines. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={image.url} alt={image.label ? `${image.label} (près de ${name})` : `Photo de ${name}`} loading="lazy" referrerPolicy="no-referrer"
              onError={() => imageFailed(image)}
              className="h-full w-full object-cover" />
            {image.kind && image.kind !== "place" && (
              <span className="absolute bottom-0 left-0 right-0 truncate bg-black/55 px-1 py-px text-center text-[9px] font-medium leading-tight text-white">
                {image.kind === "area" ? "Quartier" : "Ville"}
              </span>
            )}
          </a>
        ) : (
          <div role="img" className="grid h-full w-full place-items-center" aria-label={loading ? `Recherche d'une photo de ${name}` : `Aucune photo fiable trouvée pour ${name}`}>
            {loading ? (
              <div className="h-full w-full animate-pulse bg-gradient-to-br from-[#f7dce3] via-[#fff5eb] to-[#e9e2f5]" />
            ) : (
              <div className="flex flex-col items-center gap-1">
                <CategoryBadge category={category} size={Math.round(size * 0.56)} />
                {size >= 100 && <span className="flex items-center gap-1 text-[9px] text-stone-500"><ImageOff size={10} />Photo indisponible</span>}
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
  return <PlaceThumbnail name={name} place={place} city={city} category={category} fill tripId={tripId} activityId={activityId} />;
}
