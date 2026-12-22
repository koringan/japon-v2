"use client";
import { useState } from "react";
import { GOOGLE_MAPS_KEY } from "@/lib/googleMaps";
import GoogleMap from "./GoogleMap";
import OsmMap from "./OsmMap";
import type { TripMapProps } from "./types";

// Carte Google si NEXT_PUBLIC_GOOGLE_MAPS_API_KEY est définie, sinon (ou si Google refuse la clé) carte OpenStreetMap.
// `googlePois` : les lieux alentour viennent de Google. Ses conditions interdisent de les montrer sur une autre carte que
// la sienne : sur OpenStreetMap, ils restent dans la liste, sans repère.
export default function TripMap({ googlePois, ...props }: TripMapProps & { googlePois: boolean }) {
  const [engine, setEngine] = useState<"google" | "osm">(GOOGLE_MAPS_KEY ? "google" : "osm");
  const [fellBack, setFellBack] = useState(false);
  const allowed = engine === "google" || !googlePois ? props : { ...props, markers: props.markers.filter((m) => !m.poi) };
  return (
    <>
      {engine === "google"
        ? <GoogleMap {...props} onUnavailable={() => { setFellBack(true); setEngine("osm"); }} />
        : <OsmMap {...allowed} />}
      {fellBack && <p role="status" className="map-fallback">Carte Google indisponible : carte OpenStreetMap à la place.</p>}
    </>
  );
}
