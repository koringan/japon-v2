"use client";
import { useState } from "react";
import { GOOGLE_MAPS_KEY } from "@/lib/googleMaps";
import GoogleMap from "./GoogleMap";
import OsmMap from "./OsmMap";
import type { TripMapProps } from "./types";

// Carte Google si NEXT_PUBLIC_GOOGLE_MAPS_API_KEY est définie, sinon (ou si Google refuse la clé) carte OpenStreetMap.
export default function TripMap(props: TripMapProps) {
  const [engine, setEngine] = useState<"google" | "osm">(GOOGLE_MAPS_KEY ? "google" : "osm");
  const [fellBack, setFellBack] = useState(false);
  return (
    <>
      {fellBack && (
        <p role="status" className="text-sm text-amber-800">
          La carte Google n&apos;a pas pu se charger (clé refusée ou réseau) : carte OpenStreetMap affichée à la place.
        </p>
      )}
      {engine === "google"
        ? <GoogleMap {...props} onUnavailable={() => { setFellBack(true); setEngine("osm"); }} />
        : <OsmMap {...props} />}
    </>
  );
}
