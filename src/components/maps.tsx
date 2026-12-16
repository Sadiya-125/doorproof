"use client";
import { useEffect, useRef, useState } from "react";

import "maplibre-gl/dist/maplibre-gl.css";
import { Layers, Search, Loader2 } from "lucide-react";
import { haversineM } from "@/lib/geo";
import { fmtMetres, GEOFENCE_M, matchGeofence } from "@/lib/risk";

const MAPTILER = process.env.NEXT_PUBLIC_MAPTILER_KEY;
const LOCATIONIQ = process.env.NEXT_PUBLIC_LOCATIONIQ_API_KEY;

export interface MapPoint { lat: number; lng: number; color: string; title: string; size?: number; href?: string }
export interface MapCircle { lat: number; lng: number; radiusM: number; color: string }
export interface MapLine { from: { lat: number; lng: number }; to: { lat: number; lng: number }; color: string }

function styleUrl(satellite: boolean, forceOsm = false) {
  if (MAPTILER && !forceOsm) return `https://api.maptiler.com/maps/${satellite ? "hybrid" : "streets-v2"}/style.json?key=${MAPTILER}`;
  // Without a MapTiler key: plain OpenStreetMap raster tiles.
  return {
    version: 8 as const,
    sources: { osm: { type: "raster" as const, tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"], tileSize: 256, attribution: "© OpenStreetMap contributors" } },
    layers: [{ id: "osm", type: "raster" as const, source: "osm" }],
  };
}

function circlePolygon(c: MapCircle, steps = 64): [number, number][] {
  const ring: [number, number][] = [];
  const dLat = c.radiusM / 111320, dLng = c.radiusM / (111320 * Math.cos((c.lat * Math.PI) / 180));
  for (let i = 0; i <= steps; i++) { const a = (i / steps) * 2 * Math.PI; ring.push([c.lng + dLng * Math.cos(a), c.lat + dLat * Math.sin(a)]); }
  return ring;
}

interface GeoResult { display_name: string; lat: string; lon: string }

/** LocationIQ forward geocoding (address search). */
export async function geocode(q: string): Promise<GeoResult[]> {
  if (!LOCATIONIQ || !q.trim()) return [];
  const res = await fetch(`https://us1.locationiq.com/v1/search?key=${LOCATIONIQ}&q=${encodeURIComponent(q)}&format=json&countrycodes=in&limit=5`);
  if (!res.ok) return [];
  return (await res.json()) as GeoResult[];
}
/** LocationIQ reverse geocoding: the street address at a coordinate. */
export async function reverseGeocode(lat: number, lng: number): Promise<string | null> {
  if (!LOCATIONIQ) return null;
  const res = await fetch(`https://us1.locationiq.com/v1/reverse?key=${LOCATIONIQ}&lat=${lat}&lon=${lng}&format=json`);
  if (!res.ok) return null;
  return ((await res.json()) as { display_name?: string }).display_name ?? null;
}

/**
 * Interactive map (MapLibre GL with MapTiler streets or satellite tiles) with markers,
 * geofence circles, lines and optional LocationIQ address search.
 */
export function MapView({ points, circles = [], lines = [], center, height = 260, zoom = 15, label, searchable = false }: {
  points: MapPoint[]; circles?: MapCircle[]; lines?: MapLine[]; center: { lat: number; lng: number }; height?: number; zoom?: number; label: string; searchable?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const mapRef = useRef<import("maplibre-gl").Map | null>(null);
  const overlays = useRef<{ remove: () => void }[]>([]);
  const [satellite, setSatellite] = useState(false);
  const [ready, setReady] = useState(0);
  const [err, setErr] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [results, setResults] = useState<GeoResult[]>([]);
  const [searching, setSearching] = useState(false);
  const sig = JSON.stringify([points, circles, lines]);

  // Create the map once per style.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { Map, NavigationControl, setWorkerUrl } = await import("maplibre-gl");
        // The bundler cannot resolve MapLibre's worker next to its chunk, so it is served from /public (copied at build).
        setWorkerUrl("/maplibre-gl-worker.mjs");
        if (cancelled || !ref.current) return;
        const map = new Map({ container: ref.current, style: styleUrl(satellite), center: [center.lng, center.lat], zoom, attributionControl: { compact: true } });
        map.addControl(new NavigationControl({ showCompass: false }), "top-right");
        map.on("load", () => { if (!cancelled) setReady((n) => n + 1); });
        let fellBack = false;
        map.on("error", () => {
          if (cancelled || map.loaded()) return;
          // MapTiler style refused (bad key or origin): fall back to OpenStreetMap tiles so the map still shows.
          if (MAPTILER && !fellBack) { fellBack = true; map.setStyle(styleUrl(false, true)); setErr("MapTiler tiles could not load, showing OpenStreetMap. Check the key's allowed origins."); }
        });
        mapRef.current = map;
      } catch (e) { if (!cancelled) setErr((e as Error).message); }
    })();
    return () => { cancelled = true; mapRef.current?.remove(); mapRef.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [satellite]);

  // Draw overlays whenever data changes.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    let cancelled = false;
    (async () => {
      const { Marker, Popup, LngLatBounds } = await import("maplibre-gl");
      if (cancelled) return;
      overlays.current.forEach((o) => o.remove()); overlays.current = [];
      for (const id of ["dp-fence-fill", "dp-fence-line", "dp-lines"]) if (map.getLayer(id)) map.removeLayer(id);
      for (const id of ["dp-fence", "dp-lines"]) if (map.getSource(id)) map.removeSource(id);
      map.addSource("dp-fence", { type: "geojson", data: { type: "FeatureCollection", features: circles.map((c) => ({ type: "Feature", properties: { color: c.color }, geometry: { type: "Polygon", coordinates: [circlePolygon(c)] } })) } });
      map.addLayer({ id: "dp-fence-fill", type: "fill", source: "dp-fence", paint: { "fill-color": ["get", "color"], "fill-opacity": 0.15 } });
      map.addLayer({ id: "dp-fence-line", type: "line", source: "dp-fence", paint: { "line-color": ["get", "color"], "line-width": 2 } });
      map.addSource("dp-lines", { type: "geojson", data: { type: "FeatureCollection", features: lines.map((l) => ({ type: "Feature", properties: { color: l.color }, geometry: { type: "LineString", coordinates: [[l.from.lng, l.from.lat], [l.to.lng, l.to.lat]] } })) } });
      map.addLayer({ id: "dp-lines", type: "line", source: "dp-lines", paint: { "line-color": ["get", "color"], "line-width": 3, "line-dasharray": [2, 1.5] } });
      const bounds = new LngLatBounds();
      for (const p of points) {
        const el = document.createElement(p.href ? "a" : "div");
        const px = (p.size ?? 7) * 2;
        el.style.cssText = `width:${px}px;height:${px}px;border-radius:9999px;background:${p.color};border:2px solid #fff;box-shadow:0 1px 4px rgba(3,46,86,.45);display:block;cursor:${p.href ? "pointer" : "default"}`;
        el.setAttribute("aria-label", p.title);
        if (p.href) (el as HTMLAnchorElement).href = p.href;
        overlays.current.push(new Marker({ element: el }).setLngLat([p.lng, p.lat]).setPopup(new Popup({ offset: 10, closeButton: false }).setText(p.title)).addTo(map));
        bounds.extend([p.lng, p.lat]);
      }
      if (points.length > 1) map.fitBounds(bounds, { padding: 48, maxZoom: 16, duration: 600 });
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig, ready]);

  async function search(e: React.FormEvent) {
    e.preventDefault();
    setSearching(true);
    try { setResults(await geocode(q)); } catch { setResults([]); } finally { setSearching(false); }
  }

  return (
    <div className="relative overflow-hidden rounded-lg border border-slate-200 bg-slate-100" style={{ height }}>
      {/* Inline style: MapLibre's unlayered .maplibregl-map rule (position: relative) would override a Tailwind class and collapse the map to 0 px. */}
      <div ref={ref} role="region" aria-label={label} style={{ position: "absolute", inset: 0 }} />
      <button type="button" onClick={() => { setReady(0); setSatellite((v) => !v); }} disabled={!MAPTILER}
        className="absolute left-2 top-2 z-10 flex items-center gap-1 rounded-md bg-white/95 px-2 py-1 text-xs font-medium text-blue-800 shadow disabled:hidden">
        <Layers className="size-3.5" />{satellite ? "Streets" : "Satellite"}
      </button>
      {searchable && LOCATIONIQ ? (
        <form onSubmit={search} className="absolute left-2 right-12 top-10 z-10 max-w-sm sm:left-24 sm:top-2">
          <div className="flex items-center gap-1 rounded-md bg-white/95 px-2 shadow">
            <Search className="size-3.5 text-slate-400" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search a place or address" aria-label="Search a place or address" className="h-7 w-full bg-transparent text-xs outline-none" />
            {searching ? <Loader2 className="size-3.5 animate-spin text-slate-400" /> : null}
          </div>
          {results.length ? <ul className="mt-1 max-h-48 overflow-auto rounded-md bg-white text-xs shadow">
            {results.map((r) => <li key={r.lat + r.lon}><button type="button" className="w-full px-2 py-1.5 text-left hover:bg-blue-50" onClick={() => { mapRef.current?.flyTo({ center: [Number(r.lon), Number(r.lat)], zoom: 14 }); setResults([]); }}>{r.display_name}</button></li>)}
          </ul> : null}
        </form>
      ) : null}
      {err ? <p className="absolute inset-x-0 bottom-0 bg-amber-50 px-2 py-1 text-[11px] text-amber-800">{err}</p> : null}
    </div>
  );
}

const DECISION_COLOR: Record<string, string> = { GREEN: "#33a44c", AMBER: "#f59e0b", RED: "#dc2626" };
export const decisionColor = (d: string | null | undefined) => DECISION_COLOR[d ?? ""] ?? "#94a3b8";

/** Piecewise radial scale so the geofence and 2 km both stay readable on one radar. */
function radarR(m: number) {
  if (m <= GEOFENCE_M) return (m / GEOFENCE_M) * 34;
  if (m <= 500) return 34 + ((m - GEOFENCE_M) / (500 - GEOFENCE_M)) * 22;
  if (m <= 1000) return 56 + ((m - 500) / 500) * 16;
  return Math.min(92, 72 + ((m - 1000) / 2000) * 20);
}

/** Doorstep radar, centred on the target that counts: the address, or the customer when the rider is closer to them. */
export function DoorRadar({ address, customer, rider, decision, size = 220 }: { address: { lat: number; lng: number }; customer?: { lat: number; lng: number } | null; rider: { lat: number; lng: number } | null; decision?: string | null; size?: number }) {
  let x = 100, y = 100, dist = 0, inside = false, who = "the address";
  if (rider) {
    const f = matchGeofence(haversineM(rider.lat, rider.lng, address.lat, address.lng), customer ? haversineM(rider.lat, rider.lng, customer.lat, customer.lng) : null);
    const dest = f.nearest === "customer" ? customer! : address;
    inside = f.by !== null; if (f.nearest === "customer") who = "the customer";
    const dy = (rider.lat - dest.lat) * 111320;
    const dx = (rider.lng - dest.lng) * 111320 * Math.cos((dest.lat * Math.PI) / 180);
    dist = Math.round(Math.hypot(dx, dy));
    const r = radarR(dist), a = Math.atan2(dy, dx);
    x = 100 + r * Math.cos(a); y = 100 - r * Math.sin(a);
  }
  const col = decision ? decisionColor(decision) : "#065dac";
  return (
    <figure className="flex flex-col items-center">
      <svg viewBox="0 0 200 200" width={size} height={size} role="img" aria-label={rider ? `Rider ${dist} metres from ${who}; the limit is ${GEOFENCE_M} metres` : "Doorstep radar, no location yet"}>
        <defs>
          <radialGradient id="dp-bg" cx="50%" cy="50%" r="50%"><stop offset="0%" stopColor="#0a4f93" /><stop offset="100%" stopColor="#032e56" /></radialGradient>
          <linearGradient id="dp-sw" x1="0" x2="1"><stop offset="0%" stopColor="#ffffff" stopOpacity="0" /><stop offset="100%" stopColor="#ffffff" stopOpacity=".28" /></linearGradient>
        </defs>
        <circle cx="100" cy="100" r="96" fill="url(#dp-bg)" />
        {[56, 72, 92].map((r) => <circle key={r} cx="100" cy="100" r={r} fill="none" stroke="#ffffff" strokeOpacity=".16" strokeDasharray="2 3" />)}
        <circle cx="100" cy="100" r="34" fill="#33a44c" fillOpacity=".22" stroke="#33a44c" strokeWidth="1.5" />
        <line x1="100" y1="6" x2="100" y2="194" stroke="#ffffff" strokeOpacity=".08" /><line x1="6" y1="100" x2="194" y2="100" stroke="#ffffff" strokeOpacity=".08" />
        <g className="dp-sweep"><path d="M100 100 L196 100 A96 96 0 0 0 167.9 32.1 Z" fill="url(#dp-sw)" /></g>
        <text x="100" y="62" textAnchor="middle" fontSize="7" fill="#d3eed8">{GEOFENCE_M} m</text>
        <text x="100" y="42" textAnchor="middle" fontSize="6" fill="#ffffff" fillOpacity=".5">500 m</text>
        <text x="100" y="26" textAnchor="middle" fontSize="6" fill="#ffffff" fillOpacity=".5">1 km</text>
        <text x="100" y="12" textAnchor="middle" fontSize="6" fill="#ffffff" fillOpacity=".5">3 km</text>
        <rect x="95" y="95" width="10" height="10" rx="2" fill="#ffffff" />
        {rider ? <>
          <line x1="100" y1="100" x2={x} y2={y} stroke={col} strokeWidth="1.2" strokeDasharray="3 2" />
          <circle cx={x} cy={y} r="3" fill={col} className="dp-ping" />
          <circle cx={x} cy={y} r="4.5" fill={col} stroke="#fff" strokeWidth="1.5" />
        </> : null}
      </svg>
      <figcaption className="mt-1 text-center text-xs text-slate-600">
        {rider ? <><span className={`font-semibold ${inside ? "text-emerald-700" : "text-red-600"}`}>{fmtMetres(dist)}</span> from {who}, {inside ? "in range" : "out of range"}</> : "Set the rider location to see it on the radar"}
      </figcaption>
    </figure>
  );
}
