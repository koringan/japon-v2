"use client";
import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useRef, useState } from "react";
import type { Map as MLMap, Marker, GeoJSONSource } from "maplibre-gl";
import { createPin, pinZ, type PinHandle } from "./pin";
import { MAP_BOX, type MapMarker, type MapPoint, type TripMapProps } from "./types";

// Carte OpenStreetMap (MapLibre) : utilisée sans clé Google, ou si Google refuse la clé.
export default function OsmMap({ markers, line, onMarkerMoved }: TripMapProps) {
  const div = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MLMap | null>(null);
  // Un repère par envie, indexé par identifiant : un rechargement ne recrée que ce qui a changé (pas de clignotement, pas de glisser interrompu).
  const store = useRef<Map<string, { marker: Marker; pin: PinHandle }>>(new Map());
  const dragging = useRef(false);
  const fitted = useRef("");
  const fittedLine = useRef("");
  const moved = useRef(onMarkerMoved);
  useEffect(() => { moved.current = onMarkerMoved; });
  const [gen, setGen] = useState(0);
  const markersSig = JSON.stringify(markers);
  const lineSig = JSON.stringify(line);

  useEffect(() => {
    let map: MLMap | undefined;
    let gone = false;
    const markersOf = store.current;
    import("maplibre-gl").then((ml) => {
      if (gone || !div.current) return;
      // Fichiers copiés par scripts/copy-maplibre-worker.mjs ; la version évite de servir un ancien worker gardé en cache.
      ml.setWorkerUrl(`${location.origin}/maplibre/maplibre-gl-worker.mjs?v=${ml.getVersion()}`);
      map = new ml.Map({
        container: div.current, center: [138, 36], zoom: 4.5,
        style: {
          version: 8,
          sources: { osm: { type: "raster", tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"], tileSize: 256, maxzoom: 19, attribution: "© OpenStreetMap contributors" } },
          layers: [{ id: "osm", type: "raster", source: "osm" }],
        },
      });
      const m = map;
      m.on("load", () => {
        m.addSource("route", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
        m.addLayer({ id: "route", type: "line", source: "route", paint: { "line-color": "#B91C1C", "line-width": 3 } });
        mapRef.current = m;
        setGen((g) => g + 1);
      });
    });
    return () => {
      gone = true;
      map?.remove();
      mapRef.current = null;
      for (const e of markersOf.values()) e.pin.destroy();
      markersOf.clear(); // les repères appartenaient à cette carte ; la prochaine les recrée
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const list = JSON.parse(markersSig) as MapMarker[];
    let gone = false;
    import("maplibre-gl").then((ml) => {
      if (gone) return;
      const live = new Set(list.map((p) => p.id));
      for (const [id, e] of store.current) {
        if (!live.has(id)) {
          e.marker.remove();
          e.pin.destroy();
          store.current.delete(id);
        }
      }
      const bounds = new ml.LngLatBounds();
      for (const p of list) {
        const e = store.current.get(p.id);
        if (!e) {
          const pin = createPin(p);
          pin.el.style.zIndex = String(pinZ(p));
          const m = new ml.Marker({ element: pin.el, anchor: "bottom", draggable: true })
            .setLngLat([p.lon, p.lat])
            .setPopup(new ml.Popup({ offset: 44 }).setText(p.popup))
            .addTo(map);
          m.on("dragstart", () => { dragging.current = true; });
          m.on("dragend", () => {
            dragging.current = false;
            moved.current(p.id, m.getLngLat().lat, m.getLngLat().lng);
          });
          store.current.set(p.id, { marker: m, pin });
        } else {
          e.pin.draw(p);
          e.pin.el.style.zIndex = String(pinZ(p));
          const at = e.marker.getLngLat();
          if (!dragging.current && (Math.abs(at.lng - p.lon) > 1e-9 || Math.abs(at.lat - p.lat) > 1e-9)) e.marker.setLngLat([p.lon, p.lat]);
          e.marker.getPopup()?.setText(p.popup);
        }
        bounds.extend([p.lon, p.lat]);
      }
      const key = list.map((p) => p.id).join();
      if (!bounds.isEmpty() && fitted.current !== key) {
        fitted.current = key;
        // Une journée est déjà cadrée (arrivée par un lien « ?jour= ») : on ne dézoome pas sur tout le voyage.
        if (!fittedLine.current) map.fitBounds(bounds, { padding: 60, maxZoom: 13, duration: 0 });
      }
    });
    return () => { gone = true; };
  }, [gen, markersSig]);

  useEffect(() => {
    const map = mapRef.current;
    const src = map?.getSource("route") as GeoJSONSource | undefined;
    if (!map || !src) return;
    const pts = JSON.parse(lineSig) as MapPoint[];
    if (pts.length < 2) {
      src.setData({ type: "FeatureCollection", features: [] });
      fittedLine.current = "";
      return;
    }
    src.setData({ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: pts.map((l) => [l.lon, l.lat]) } });
    if (fittedLine.current !== lineSig) {
      fittedLine.current = lineSig;
      const lons = pts.map((l) => l.lon), lats = pts.map((l) => l.lat);
      map.fitBounds([[Math.min(...lons), Math.min(...lats)], [Math.max(...lons), Math.max(...lats)]], { padding: 60, maxZoom: 14 });
    }
  }, [lineSig, gen]);

  return (
    <>
      <div ref={div} className={MAP_BOX} />
      <p className="text-xs opacity-70">Fond de carte © OpenStreetMap contributors.</p>
    </>
  );
}
