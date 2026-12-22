"use client";
import { useEffect, useRef, useState } from "react";
import { GOOGLE_MAP_ID, loadGoogleMaps, onGoogleAuthFailure } from "@/lib/googleMaps";
import { createPin, pinZ, type PinHandle } from "./pin";
import { MAP_BOX, type MapMarker, type MapPoint, type TripMapProps } from "./types";

type Entry = { marker: google.maps.marker.AdvancedMarkerElement; pin: PinHandle; popup: string };

// La position d'un repère est un LatLng (lat() / lng()) ou un littéral ({lat, lng}) selon la façon dont elle a été fixée.
function latLng(position: google.maps.marker.AdvancedMarkerElement["position"]) {
  if (!position) return null;
  const p = position as unknown as { lat: number | (() => number); lng: number | (() => number) };
  return { lat: typeof p.lat === "function" ? p.lat() : p.lat, lng: typeof p.lng === "function" ? p.lng() : p.lng };
}

// Retire un repère de la carte (hors du composant : la propriété `map` appartient à Google, pas à React).
function detach(e: Entry) { e.marker.map = null; e.pin.destroy(); }
function redraw(e: Entry, p: MapMarker) { e.pin.draw(p); e.marker.zIndex = pinZ(p); }

function fit(map: google.maps.Map, pts: MapPoint[], maxZoom: number) {
  const b = new google.maps.LatLngBounds();
  for (const p of pts) b.extend({ lat: p.lat, lng: p.lon });
  map.fitBounds(b, 60);
  // fitBounds zoome au maximum sur un seul point : on plafonne une fois la carte en place.
  google.maps.event.addListenerOnce(map, "idle", () => { if ((map.getZoom() ?? 0) > maxZoom) map.setZoom(maxZoom); });
}

// Carte Google (Maps JavaScript API). `onUnavailable` est appelé si le script ne se charge pas ou si Google refuse la clé :
// la page affiche alors la carte OpenStreetMap à la place.
export default function GoogleMap({ markers, line, onMarkerMoved, onUnavailable }: TripMapProps & { onUnavailable: () => void }) {
  const div = useRef<HTMLDivElement>(null);
  const mapRef = useRef<google.maps.Map | null>(null);
  const info = useRef<google.maps.InfoWindow | null>(null);
  const polyline = useRef<google.maps.Polyline | null>(null);
  const store = useRef<Map<string, Entry>>(new Map());
  const dragging = useRef(false);
  const fitted = useRef("");
  const fittedLine = useRef("");
  const moved = useRef(onMarkerMoved);
  const unavailable = useRef(onUnavailable);
  useEffect(() => { moved.current = onMarkerMoved; unavailable.current = onUnavailable; });
  const [gen, setGen] = useState(0);
  const markersSig = JSON.stringify(markers);
  const lineSig = JSON.stringify(line);

  useEffect(() => {
    let gone = false;
    const entries = store.current;
    const stopAuth = onGoogleAuthFailure(() => unavailable.current());
    loadGoogleMaps()
      .then(async () => {
        const { Map } = (await google.maps.importLibrary("maps")) as google.maps.MapsLibrary;
        await google.maps.importLibrary("marker");
        if (gone || !div.current) return;
        const map = new Map(div.current, {
          center: { lat: 36, lng: 138 }, zoom: 5, mapId: GOOGLE_MAP_ID,
          mapTypeControl: false, streetViewControl: false,
        });
        info.current = new google.maps.InfoWindow();
        polyline.current = new google.maps.Polyline({ map, strokeColor: "#B91C1C", strokeWeight: 3, path: [] });
        mapRef.current = map;
        setGen((g) => g + 1);
      })
      .catch((e) => { console.error(e); if (!gone) unavailable.current(); });
    return () => {
      gone = true;
      stopAuth();
      for (const e of entries.values()) detach(e);
      entries.clear();
      polyline.current?.setMap(null);
      polyline.current = null;
      info.current?.close();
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
      const e = store.current.get(p.id);
      if (!e) {
        const pin = createPin(p);
        const marker = new AdvancedMarkerElement({
          map, position: { lat: p.lat, lng: p.lon }, title: p.popup, gmpDraggable: true, gmpClickable: true,
          content: pin.el, zIndex: pinZ(p),
        });
        const entry: Entry = { marker, pin, popup: p.popup };
        marker.addEventListener("gmp-click", () => {
          // Texte brut (pas de HTML) : les noms d'envies viennent des participants.
          const box = document.createElement("div");
          box.textContent = entry.popup;
          info.current?.setContent(box);
          info.current?.open({ map, anchor: marker });
        });
        marker.addEventListener("gmp-dragstart", () => { dragging.current = true; });
        marker.addEventListener("gmp-dragend", () => {
          dragging.current = false;
          const at = latLng(marker.position);
          if (at) moved.current(p.id, at.lat, at.lng);
        });
        store.current.set(p.id, entry);
      } else {
        redraw(e, p);
        e.popup = p.popup;
        e.marker.title = p.popup;
        const at = latLng(e.marker.position);
        if (!dragging.current && (!at || Math.abs(at.lat - p.lat) > 1e-9 || Math.abs(at.lng - p.lon) > 1e-9)) e.marker.position = { lat: p.lat, lng: p.lon };
      }
    }
    const key = list.map((p) => p.id).join();
    if (list.length > 0 && fitted.current !== key) {
      fitted.current = key;
      fit(map, list, 13);
    }
  }, [gen, markersSig]);

  useEffect(() => {
    const map = mapRef.current;
    const path = polyline.current;
    if (!map || !path) return;
    const pts = JSON.parse(lineSig) as MapPoint[];
    if (pts.length < 2) {
      path.setPath([]);
      fittedLine.current = "";
      return;
    }
    path.setPath(pts.map((p) => ({ lat: p.lat, lng: p.lon })));
    if (fittedLine.current !== lineSig) {
      fittedLine.current = lineSig;
      fit(map, pts, 14);
    }
  }, [lineSig, gen]);

  return (
    <>
      <div ref={div} className={MAP_BOX} />
      <p className="text-xs opacity-70">Positions des lieux : © OpenStreetMap contributors (Nominatim).</p>
    </>
  );
}
