"use client";
import { useEffect, useRef, useState } from "react";
import { GOOGLE_MAP_ID, loadGoogleMaps, onGoogleAuthFailure } from "@/lib/googleMaps";
import { createMeDot, createPin, pinZ, type PinHandle } from "./pin";
import { MAP_BOX, MAX_ZOOM, boundsOf, type MapLine, type MapMarker, type TripMapProps } from "./types";

type Entry = { marker: google.maps.marker.AdvancedMarkerElement; pin: PinHandle };

// La position d'un repère est un LatLng (lat() / lng()) ou un littéral ({lat, lng}) selon la façon dont elle a été fixée.
function latLng(position: google.maps.marker.AdvancedMarkerElement["position"]) {
  if (!position) return null;
  const p = position as unknown as { lat: number | (() => number); lng: number | (() => number) };
  return { lat: typeof p.lat === "function" ? p.lat() : p.lat, lng: typeof p.lng === "function" ? p.lng() : p.lng };
}

// Hors du composant : ces propriétés appartiennent à Google, pas à React.
function detach(e: Entry) { e.marker.map = null; e.pin.destroy(); }
function dress(e: Entry, p: MapMarker, editable: boolean) {
  e.marker.zIndex = pinZ(p);
  e.marker.title = p.step ? `Étape ${p.step} : ${p.label}` : p.label;
  e.marker.gmpDraggable = editable && !p.poi && !p.leg;
}

// Carte Google (Maps JavaScript API). `onUnavailable` est appelé si le script ne se charge pas ou si Google refuse la clé :
// la page affiche alors la carte OpenStreetMap à la place.
export default function GoogleMap({ markers, lines, view, me, editable, onSelect, onMarkerMoved, onUnavailable }: TripMapProps & { onUnavailable: () => void }) {
  const div = useRef<HTMLDivElement>(null);
  const mapRef = useRef<google.maps.Map | null>(null);
  const paths = useRef<google.maps.Polyline[]>([]);
  const store = useRef<Map<string, Entry>>(new Map());
  const meMarker = useRef<google.maps.marker.AdvancedMarkerElement | null>(null);
  const dragging = useRef(false);
  const shownView = useRef("");
  const cb = useRef({ onSelect, onMarkerMoved, onUnavailable });
  useEffect(() => { cb.current = { onSelect, onMarkerMoved, onUnavailable }; });
  const [gen, setGen] = useState(0);
  const markersSig = JSON.stringify(markers);
  const linesSig = JSON.stringify(lines);
  const viewSig = JSON.stringify(view);
  const meSig = JSON.stringify(me);

  useEffect(() => {
    let gone = false;
    const entries = store.current;
    const stopAuth = onGoogleAuthFailure(() => cb.current.onUnavailable());
    loadGoogleMaps()
      .then(async () => {
        const { Map } = (await google.maps.importLibrary("maps")) as google.maps.MapsLibrary;
        await google.maps.importLibrary("marker");
        if (gone || !div.current) return;
        mapRef.current = new Map(div.current, {
          center: { lat: 36, lng: 138 }, zoom: 5, mapId: GOOGLE_MAP_ID,
          mapTypeControl: false, streetViewControl: false, fullscreenControl: false,
        });
        setGen((g) => g + 1);
      })
      .catch((e) => { console.error(e); if (!gone) cb.current.onUnavailable(); });
    return () => {
      gone = true;
      stopAuth();
      for (const e of entries.values()) detach(e);
      entries.clear();
      for (const l of paths.current) l.setMap(null);
      paths.current = [];
      if (meMarker.current) meMarker.current.map = null;
      meMarker.current = null;
      shownView.current = "";
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const list = JSON.parse(markersSig) as MapMarker[];
    const { AdvancedMarkerElement } = google.maps.marker;
    const live = new Set(list.map((p) => p.id));
    for (const [id, e] of store.current) {
      if (!live.has(id)) { detach(e); store.current.delete(id); }
    }
    for (const p of list) {
      let e = store.current.get(p.id);
      if (!e) {
        const pin = createPin(p);
        const marker = new AdvancedMarkerElement({ map, position: { lat: p.lat, lng: p.lon }, gmpClickable: true, content: pin.el });
        marker.addEventListener("gmp-click", () => cb.current.onSelect(p.id));
        marker.addEventListener("gmp-dragstart", () => { dragging.current = true; });
        marker.addEventListener("gmp-dragend", () => {
          dragging.current = false;
          const at = latLng(marker.position);
          if (at) cb.current.onMarkerMoved(p.id, at.lat, at.lng);
        });
        e = { marker, pin };
        store.current.set(p.id, e);
      } else {
        e.pin.draw(p);
        const at = latLng(e.marker.position);
        if (!dragging.current && (!at || Math.abs(at.lat - p.lat) > 1e-9 || Math.abs(at.lng - p.lon) > 1e-9)) e.marker.position = { lat: p.lat, lng: p.lon };
      }
      dress(e, p, editable);
    }
  }, [gen, markersSig, editable]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    for (const l of paths.current) l.setMap(null);
    paths.current = (JSON.parse(linesSig) as MapLine[]).filter((l) => l.points.length > 1).map((l) =>
{
        const solid = l.kind === "walk";
        const color = l.kind === "hop" ? "#77708a" : l.color, weight = (solid ? 5 : 3) + (l.active ? 3 : 0);
        const path = new google.maps.Polyline({
          map, strokeColor: color, strokeWeight: weight, strokeOpacity: solid ? 1 : 0, clickable: l.kind !== "hop", path: l.points.map((p) => ({ lat: p.lat, lng: p.lon })),
          // Pointillés : Google les dessine avec un symbole répété sur un trait transparent.
          icons: solid
            ? [{ icon: { path: google.maps.SymbolPath.FORWARD_OPEN_ARROW, scale: 2, strokeColor: "#ffffff", strokeWeight: 2 }, offset: "50%", repeat: "90px" }]
            : [{ icon: { path: "M 0,-1 0,1", strokeOpacity: 1, scale: weight }, offset: "0", repeat: "14px" }],
        });
        path.addListener("click", () => cb.current.onSelect(l.id));
        return path;
      });
  }, [linesSig, gen]);

  useEffect(() => {
    const map = mapRef.current;
    const v = JSON.parse(viewSig) as TripMapProps["view"];
    if (!map || v.points.length === 0 || shownView.current === v.key) return;
    shownView.current = v.key;
    const [west, south, east, north] = boundsOf(v.points);
    map.fitBounds({ west, south, east, north }, { top: 70, left: 50, right: 50, bottom: v.lift ? Math.round(map.getDiv().clientHeight * 0.5) : 50 });
    // fitBounds zoome au maximum sur un seul point : on plafonne une fois la carte en place.
    google.maps.event.addListenerOnce(map, "idle", () => { if ((map.getZoom() ?? 0) > MAX_ZOOM) map.setZoom(MAX_ZOOM); });
  }, [viewSig, gen]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const at = JSON.parse(meSig) as TripMapProps["me"];
    if (!at) { if (meMarker.current) meMarker.current.map = null; meMarker.current = null; return; }
    if (meMarker.current) meMarker.current.position = { lat: at.lat, lng: at.lon };
    else meMarker.current = new google.maps.marker.AdvancedMarkerElement({ map, position: { lat: at.lat, lng: at.lon }, content: createMeDot(), title: "Ta position" });
  }, [meSig, gen]);

  return <div ref={div} className={MAP_BOX} />;
}
