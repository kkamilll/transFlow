'use client';

import 'leaflet/dist/leaflet.css';
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Locate, Maximize2, Minimize2 } from 'lucide-react';
import L from 'leaflet';
import { CircleMarker, MapContainer, Marker, Polyline, TileLayer, Tooltip, useMap } from 'react-leaflet';
import type { Driver, LatLng, TransportOrder, Vehicle } from '@/types/fleet';
import { lookupCity } from '@/lib/cities';
import { formatDate } from '@/lib/dates';
import { formatDuration, orderProgress, ratePerKm } from '@/lib/finance';
import { lookup, orderStatus } from '@/lib/labels';
import { TILES } from '@/lib/map-config';
import { useIsDark } from '@/lib/theme';

export interface RouteMapProps {
  orders: TransportOrder[];
  vehicles: Vehicle[];
  drivers: Driver[];
  selectedId?: string | null;
  onSelect?: (order: TransportOrder) => void;
  className?: string;
}

interface Route {
  order: TransportOrder;
  path: LatLng[];
  onRoad: boolean; // true = real road geometry, false = straight-line fallback
  truck: LatLng | null;
  done: LatLng[]; // travelled part, estimated from dates
  gpsAt?: string; // set when the truck position comes from a GPS tracker
}

/** GPS reading counts as live for 3 hours. */
const GPS_MAX_AGE_MS = 3 * 60 * 60 * 1000;
const freshGps = (v?: Vehicle) => (v?.position && Date.now() - new Date(v.position.at).getTime() < GPS_MAX_AGE_MS ? v.position : undefined);

/** Splits a path at fraction p (0..1) of its length: [travelled, remaining]. */
function splitPath(path: LatLng[], p: number): [LatLng[], LatLng[]] {
  // longitude degrees shrink towards the poles
  const len = (a: LatLng, b: LatLng) => Math.hypot(a[0] - b[0], (a[1] - b[1]) * Math.cos((a[0] * Math.PI) / 180));
  const seg = path.slice(1).map((pt, i) => len(path[i], pt));
  let target = seg.reduce((x, y) => x + y, 0) * p;
  for (let i = 0; i < seg.length; i++) {
    if (target <= seg[i]) {
      const t = seg[i] ? target / seg[i] : 0;
      const at: LatLng = [path[i][0] + (path[i + 1][0] - path[i][0]) * t, path[i][1] + (path[i + 1][1] - path[i][1]) * t];
      return [[...path.slice(0, i + 1), at], [at, ...path.slice(i + 1)]];
    }
    target -= seg[i];
  }
  return [path, [path[path.length - 1]]];
}

/** Registrations are user input, so they are escaped before going into the icon's HTML. */
const escape = (t: string) => t.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const truckIcon = (selected: boolean, registration?: string) =>
  L.divIcon({
    className: '',
    html: `<div class="map-truck${selected ? ' map-truck-selected' : ''}"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2"/><path d="M15 18H9"/><path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14"/><circle cx="17" cy="18" r="2"/><circle cx="7" cy="18" r="2"/></svg></div>${registration ? `<div class="map-truck-label">${escape(registration)}</div>` : ''}`,
    iconSize: [30, 30],
    iconAnchor: [15, 15],
  });

const boundsOf = (routes: Route[], selectedId?: string | null) => {
  const chosen = routes.filter((r) => r.order.id === selectedId);
  const pts = (chosen.length ? chosen : routes).flatMap((r) => r.path);
  return pts.length ? L.latLngBounds(pts) : null;
};

/** Wheel zoom only with Ctrl/⌘ (or full screen), so scrolling the page never gets stuck on the map. */
function WheelZoom({ always }: { always: boolean }) {
  const map = useMap();
  const [hint, setHint] = useState(false);
  useEffect(() => {
    const el = map.getContainer();
    let timer: ReturnType<typeof setTimeout>;
    const onWheel = (e: WheelEvent) => {
      const allowed = always || e.ctrlKey || e.metaKey;
      map.scrollWheelZoom[allowed ? 'enable' : 'disable']();
      if (allowed) return setHint(false);
      setHint(true);
      clearTimeout(timer);
      timer = setTimeout(() => setHint(false), 1200);
    };
    el.addEventListener('wheel', onWheel, { capture: true, passive: true });
    return () => {
      clearTimeout(timer);
      el.removeEventListener('wheel', onWheel, { capture: true });
    };
  }, [map, always]);
  return hint ? <div className="pointer-events-none absolute inset-x-0 bottom-8 z-[500] text-center"><span className="rounded-full bg-ink-900/85 px-3 py-1.5 text-xs text-white">Ctrl + kółko myszy przybliża mapę</span></div> : null;
}

function Fit({ routes, selectedId, size }: { routes: Route[]; selectedId?: string | null; size: unknown }) {
  const map = useMap();
  useEffect(() => {
    map.invalidateSize();
    const bounds = boundsOf(routes, selectedId);
    if (bounds) map.fitBounds(bounds, { padding: [44, 44], maxZoom: 9 });
  }, [map, routes, selectedId, size]);
  return null;
}

export default function RouteMapInner({ orders, vehicles, drivers, selectedId, onSelect, className }: RouteMapProps) {
  const dark = useIsDark();
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map>(null);
  const [full, setFull] = useState(false);

  useEffect(() => {
    const onChange = () => setFull(document.fullscreenElement === box.current);
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  const routes = useMemo<Route[]>(
    () =>
      orders.flatMap((order) => {
        const from = order.loadingCoords ?? lookupCity(order.loadingPlace);
        const to = order.unloadingCoords ?? lookupCity(order.unloadingPlace);
        if (!from || !to) return [];
        const onRoad = !!order.route?.geometry?.length;
        const path = onRoad ? order.route!.geometry : [from, to];
        const gps = order.status === 'in_transit' ? freshGps(vehicles.find((v) => v.id === order.assignedVehicleId)) : undefined;
        if (gps) return [{ order, path, onRoad, truck: [gps.lat, gps.lng] as LatLng, done: [], gpsAt: gps.at }];
        const p = orderProgress(order);
        const done = p === null ? [] : splitPath(path, p)[0];
        return [{ order, path, onRoad, done, truck: done.at(-1) ?? null }];
      }),
    [orders, vehicles],
  );

  const gpsLabel = (o: TransportOrder) => {
    const at = routes.find((r) => r.order.id === o.id)?.gpsAt;
    return at ? `GPS · ${new Date(at).toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' })}` : 'Pozycja szacowana z dat, nie GPS';
  };

  const label = (o: TransportOrder) => {
    const v = vehicles.find((x) => x.id === o.assignedVehicleId);
    const d = drivers.find((x) => x.id === o.assignedDriverId);
    const perKm = ratePerKm(o);
    return (
      <div className="min-w-44 font-sans text-xs leading-5">
        <div className="font-semibold">{o.loadingPlace} → {o.unloadingPlace}</div>
        <div className="text-slate-500">{o.orderNumber} · {lookup(orderStatus, o.status).label}</div>
        <div>{formatDate(o.loadingDate)} - {formatDate(o.unloadingDate)}</div>
        {o.route && <div>{o.route.distanceKm.toLocaleString('pl-PL')} km · ok. {formatDuration(o.route.durationH)} jazdy{perKm ? ` · ${perKm}` : ''}</div>}
        {v && <div>{v.registration}{d ? ` · ${d.firstName} ${d.lastName}` : ''}</div>}
        {o.status === 'in_transit' && <div className="text-slate-500">{gpsLabel(o)}</div>}
      </div>
    );
  };

  // draw the selected route last so it sits on top
  const ordered = [...routes].sort((a, b) => Number(a.order.id === selectedId) - Number(b.order.id === selectedId));

  const showAll = useCallback(() => {
    const bounds = boundsOf(routes);
    if (bounds) map.current?.flyToBounds(bounds, { padding: [44, 44], maxZoom: 9, duration: 0.5 });
  }, [routes]);
  const toggleFull = () => (full ? document.exitFullscreen() : box.current?.requestFullscreen())?.catch(() => {});
  const mapBtn = 'flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-surface text-slate-600 shadow-sm hover:text-slate-900';

  return (
    <div ref={box} className={`relative isolate ${className ?? ''}`}>
      <div className="absolute right-3 top-3 z-[500] flex flex-col gap-1.5">
        <button type="button" onClick={showAll} aria-label="Pokaż wszystkie trasy" title="Pokaż wszystkie trasy" className={mapBtn}><Locate className="h-4 w-4" /></button>
        {typeof document !== 'undefined' && document.fullscreenEnabled && (
          <button type="button" onClick={toggleFull} aria-label={full ? 'Zamknij pełny ekran' : 'Pełny ekran'} title={full ? 'Zamknij pełny ekran' : 'Pełny ekran'} className={mapBtn}>
            {full ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
          </button>
        )}
      </div>
      <MapContainer ref={map} center={[51.5, 15]} zoom={5} zoomSnap={0.5} scrollWheelZoom={false} className="h-full w-full">
        <TileLayer
          key={dark ? 'dark' : 'light'}
          url={dark && TILES.dark ? TILES.dark : TILES.light}
          className={dark ? (TILES.dark ? '' : 'map-tiles-dark') : 'map-tiles-light'}
          attribution={TILES.attribution}
          maxZoom={19}
        />
        <Fit routes={routes} selectedId={selectedId} size={full} />
        <WheelZoom always={full} />
        {ordered.map(({ order, path, onRoad, truck, done }) => {
          const selected = order.id === selectedId;
          const dim = !!selectedId && !selected;
          const active = order.status === 'in_transit';
          const handlers = onSelect ? { click: () => onSelect(order) } : undefined;
          const color = active ? 'var(--color-series-1)' : 'var(--color-slate-500)';
          const weight = selected ? 5 : 3;
          const opacity = dim ? 0.25 : 1;
          const from = path[0];
          const to = path[path.length - 1];
          return (
            <Fragment key={order.id}>
              {/* casing under the line for contrast on any background */}
              <Polyline positions={path} pathOptions={{ color: 'var(--color-surface)', weight: weight + 3, opacity: opacity * 0.85 }} interactive={false} />
              <Polyline positions={path} pathOptions={{ color, weight, opacity, dashArray: onRoad ? undefined : '6 8' }} eventHandlers={handlers}>
                <Tooltip sticky>{label(order)}</Tooltip>
              </Polyline>
              {done.length > 1 && <Polyline positions={done} pathOptions={{ color: 'var(--color-brand-500)', weight, opacity }} interactive={false} />}
              <CircleMarker center={from} radius={selected ? 7 : 5} pathOptions={{ color: 'var(--color-slate-700)', fillColor: 'var(--color-surface)', fillOpacity: opacity, opacity, weight: 2 }} eventHandlers={handlers}>
                <Tooltip direction="top">Załadunek: {order.loadingPlace}</Tooltip>
              </CircleMarker>
              <CircleMarker center={to} radius={selected ? 7 : 5} pathOptions={{ color: 'var(--color-surface)', fillColor: 'var(--color-slate-700)', fillOpacity: opacity, opacity, weight: 2 }} eventHandlers={handlers}>
                <Tooltip direction="top">Rozładunek: {order.unloadingPlace}</Tooltip>
              </CircleMarker>
              {truck && !dim && (
                <Marker position={truck} icon={truckIcon(selected, vehicles.find((v) => v.id === order.assignedVehicleId)?.registration)} eventHandlers={handlers} zIndexOffset={selected ? 1000 : 0}>
                  <Tooltip direction="top" offset={[0, -14]}>{label(order)}</Tooltip>
                </Marker>
              )}
            </Fragment>
          );
        })}
      </MapContainer>
    </div>
  );
}
