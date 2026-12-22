"use client";
import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useRef, useState } from "react";
import type { Map as MLMap, Marker, GeoJSONSource } from "maplibre-gl";
import { createMeDot, createPin, pinZ, type PinHandle } from "./pin";
import { MAP_BOX, MAX_ZOOM, boundsOf, type MapLine, type MapMarker, type TripMapProps } from "./types";

type ML = typeof import("maplibre-gl");
// Fond détaillé et gratuit, sans clé (https://openfreemap.org) : rues nettes à tous les zooms, bâtiments en 3D. Le service ne
// garantit pas sa disponibilité : s'il ne répond pas, on affiche les images d'OpenStreetMap.
const VECTOR_STYLE = "https://tiles.openfreemap.org/styles/liberty";
const STYLE_WAIT_MS = 7000;
const RASTER_STYLE = {
  version: 8 as const,
  sources: { osm: { type: "raster" as const, tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"], tileSize: 256, maxzoom: 19, attribution: "© OpenStreetMap contributors" } },
  layers: [{ id: "osm", type: "raster" as const, source: "osm" }],
};
const loadStyle = async () => {
  const res = await fetch(VECTOR_STYLE, { signal: AbortSignal.timeout(STYLE_WAIT_MS) });
  const style = res.ok ? await res.json() : null;
  if (!Array.isArray(style?.layers)) throw new Error(`Fond de carte : HTTP ${res.status}`);
  return style;
};

type Entry = { marker: Marker; pin: PinHandle };

function describe(el: HTMLElement, p: MapMarker) {
  el.style.zIndex = String(pinZ(p));
  el.setAttribute("aria-label", p.step ? `Étape ${p.step} : ${p.label}` : p.label);
}

// Carte MapLibre (données OpenStreetMap) : utilisée sans clé Google, ou si Google refuse la clé.
export default function OsmMap({ markers, lines, view, me, editable, onSelect, onMarkerMoved }: TripMapProps) {
  const div = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MLMap | null>(null);
  const lib = useRef<ML | null>(null);
  // Un repère par lieu, indexé par identifiant : un rechargement ne recrée que ce qui a changé (pas de clignotement, pas de glisser interrompu).
  const store = useRef<Map<string, Entry>>(new Map());
  const meMarker = useRef<Marker | null>(null);
  const dragging = useRef(false);
  const shownView = useRef("");
  const [flat, setFlat] = useState(true); // fond de secours : pas de 3D
  const [tilted, setTilted] = useState(false);
  const cb = useRef({ onSelect, onMarkerMoved });
  useEffect(() => { cb.current = { onSelect, onMarkerMoved }; });
  const [gen, setGen] = useState(0);
  const markersSig = JSON.stringify(markers);
  const linesSig = JSON.stringify(lines);
  const viewSig = JSON.stringify(view);
  const meSig = JSON.stringify(me);

  useEffect(() => {
    let map: MLMap | undefined;
    let gone = false;
    let flow: ReturnType<typeof setInterval> | undefined;
    const entries = store.current;
    Promise.all([import("maplibre-gl"), loadStyle().catch((e) => { console.warn("OpenFreeMap indisponible :", e); return null; })]).then(([ml, vector]) => {
      if (gone || !div.current) return;
      // Fichiers copiés par scripts/copy-maplibre-worker.mjs ; la version évite de servir un ancien worker gardé en cache.
      ml.setWorkerUrl(`${location.origin}/maplibre/maplibre-gl-worker.mjs?v=${ml.getVersion()}`);
      map = new ml.Map({
        container: div.current, center: [138, 36], zoom: 4.5,
        style: vector ?? RASTER_STYLE, maxPitch: vector ? 65 : 0, attributionControl: { compact: true },
      });
      const m = map;
      m.addControl(new ml.NavigationControl({ showCompass: Boolean(vector), visualizePitch: true }), "top-right");
      m.on("load", () => {
        m.addSource("route", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
        const round = { "line-cap": "round" as const, "line-join": "round" as const };
        const width = (n: number) => ["case", ["get", "active"], n + 3, n] as unknown as number;
        m.addLayer({ id: "route-halo", type: "line", source: "route", filter: ["!=", ["get", "kind"], "hop"], layout: round, paint: { "line-color": "#ffffff", "line-width": width(9), "line-opacity": 0.9 } });
        m.addLayer({ id: "route-walk", type: "line", source: "route", filter: ["==", ["get", "kind"], "walk"], layout: round, paint: { "line-color": ["get", "color"], "line-width": width(5) } });
        m.addLayer({ id: "route-far", type: "line", source: "route", filter: ["==", ["get", "kind"], "far"], layout: round, paint: { "line-color": ["get", "color"], "line-width": width(3.5), "line-dasharray": [0.1, 2] } });
        m.addLayer({ id: "route-hop", type: "line", source: "route", filter: ["==", ["get", "kind"], "hop"], layout: round, paint: { "line-color": "#77708a", "line-width": 2, "line-dasharray": [2, 2.5] } });
        // Pointillés blancs qui avancent le long du chemin : ils montrent le sens de la marche.
        m.addLayer({ id: "route-flow", type: "line", source: "route", filter: ["==", ["get", "kind"], "walk"], paint: { "line-color": "#ffffff", "line-width": 2, "line-dasharray": [0, 4, 3] } });
        // Zone invisible et large : un trajet se touche facilement au doigt.
        m.addLayer({ id: "route-hit", type: "line", source: "route", filter: ["!=", ["get", "kind"], "hop"], paint: { "line-color": "#000000", "line-width": 24, "line-opacity": 0 } });
        m.on("click", "route-hit", (ev) => { const legId = ev.features?.[0]?.properties?.id; if (legId) cb.current.onSelect(legId); });
        m.on("mouseenter", "route-hit", () => { m.getCanvas().style.cursor = "pointer"; });
        m.on("mouseleave", "route-hit", () => { m.getCanvas().style.cursor = ""; });
        m.on("pitchend", () => setTilted(m.getPitch() > 10));
        if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
          let n = 0;
          flow = setInterval(() => {
            n = (n + 1) % 14;
            const x = n / 2; // un motif fait 7 unités : 4 vides, 3 pleines
            if (!document.hidden) m.setPaintProperty("route-flow", "line-dasharray", x <= 4 ? [0, x, 3, 4 - x] : [x - 4, 4, 7 - x, 0]);
          }, 90);
        }
        setFlat(!vector);
        lib.current = ml;
        mapRef.current = m;
        setGen((g) => g + 1);
      });
    });
    return () => {
      gone = true;
      clearInterval(flow);
      map?.remove();
      mapRef.current = null;
      meMarker.current = null;
      shownView.current = "";
      for (const e of entries.values()) e.pin.destroy();
      entries.clear(); // les repères appartenaient à cette carte ; la prochaine les recrée
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current, ml = lib.current;
    if (!map || !ml) return;
    const list = JSON.parse(markersSig) as MapMarker[];
    const live = new Set(list.map((p) => p.id));
    for (const [id, e] of store.current) {
      if (!live.has(id)) {
        e.marker.remove();
        e.pin.destroy();
        store.current.delete(id);
      }
    }
    for (const p of list) {
      let e = store.current.get(p.id);
      if (!e) {
        const pin = createPin(p);
        const m = new ml.Marker({ element: pin.el, anchor: p.poi || p.leg ? "center" : "bottom" }).setLngLat([p.lon, p.lat]).addTo(map);
        const pick = () => cb.current.onSelect(p.id);
        pin.el.tabIndex = 0;
        pin.el.setAttribute("role", "button");
        pin.el.addEventListener("click", (ev) => { ev.stopPropagation(); pick(); });
        pin.el.addEventListener("keydown", (ev) => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); pick(); } });
        m.on("dragstart", () => { dragging.current = true; });
        m.on("dragend", () => {
          dragging.current = false;
          cb.current.onMarkerMoved(p.id, m.getLngLat().lat, m.getLngLat().lng);
        });
        e = { marker: m, pin };
        store.current.set(p.id, e);
      } else {
        e.pin.draw(p);
        const at = e.marker.getLngLat();
        if (!dragging.current && (Math.abs(at.lng - p.lon) > 1e-9 || Math.abs(at.lat - p.lat) > 1e-9)) e.marker.setLngLat([p.lon, p.lat]);
      }
      describe(e.pin.el, p);
      e.marker.setDraggable(editable && !p.poi && !p.leg);
    }
  }, [gen, markersSig, editable]);

  useEffect(() => {
    const src = mapRef.current?.getSource("route") as GeoJSONSource | undefined;
    if (!src) return;
    src.setData({
      type: "FeatureCollection",
      features: (JSON.parse(linesSig) as MapLine[]).filter((l) => l.points.length > 1).map((l) => ({
        type: "Feature", properties: { id: l.id, kind: l.kind, color: l.color, active: Boolean(l.active) }, geometry: { type: "LineString", coordinates: l.points.map((p) => [p.lon, p.lat]) },
      })),
    });
  }, [linesSig, gen]);

  useEffect(() => {
    const map = mapRef.current;
    const v = JSON.parse(viewSig) as TripMapProps["view"];
    if (!map || v.points.length === 0 || shownView.current === v.key) return;
    const first = shownView.current === "";
    shownView.current = v.key;
    const small = map.getContainer().clientWidth < 600;
    map.fitBounds(boundsOf(v.points), { padding: { top: 70, bottom: v.lift ? Math.round(map.getContainer().clientHeight * 0.5) : 40, left: small ? 40 : 70, right: small ? 50 : 70 }, maxZoom: v.close ? 16.5 : MAX_ZOOM,
      ...(v.close && !flat ? { pitch: 55 } : {}), ...(first ? { duration: 0 } : v.close ? { duration: 2200 } : {}) });
  }, [viewSig, gen, flat]);

  useEffect(() => {
    const map = mapRef.current, ml = lib.current;
    if (!map || !ml) return;
    const at = JSON.parse(meSig) as TripMapProps["me"];
    if (!at) { meMarker.current?.remove(); meMarker.current = null; return; }
    if (meMarker.current) meMarker.current.setLngLat([at.lon, at.lat]);
    else meMarker.current = new ml.Marker({ element: createMeDot() }).setLngLat([at.lon, at.lat]).addTo(map);
  }, [meSig, gen]);

  return (
    <>
      <div ref={div} className={MAP_BOX} />
      {!flat && (
        <button type="button" className="map-3d" aria-pressed={tilted}
          onClick={() => { const m = mapRef.current; m?.easeTo({ pitch: tilted ? 0 : 58, bearing: tilted ? 0 : m.getBearing(), zoom: tilted ? m.getZoom() : Math.max(m.getZoom(), 15) }); }}>
          {tilted ? "2D" : "3D"}
        </button>
      )}
    </>
  );
}
