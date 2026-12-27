import type { LatLng } from '@/types/fleet';
import { lookupCity } from '../cities';

/** Browsers identify themselves; custom headers there would only trigger a CORS preflight. */
export const SERVICE_HEADERS: HeadersInit = typeof window === 'undefined' ? { 'User-Agent': 'TransLogix-TMS/1.0' } : {};

const cache = new Map<string, LatLng | null>();

/**
 * Place name → coordinates. Built-in table first; only unknown places go to
 * OpenStreetMap Nominatim (disable with GEOCODING=off). Only the place name is sent.
 */
export async function geocode(place: string): Promise<LatLng | null> {
  const local = lookupCity(place);
  if (local) return local;
  if (process.env.GEOCODING === 'off') return null;

  const key = place.trim().toLowerCase();
  if (cache.has(key)) return cache.get(key)!;

  try {
    const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&accept-language=pl&q=${encodeURIComponent(place.slice(0, 120))}`;
    const res = await fetch(url, {
      headers: SERVICE_HEADERS,
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return null;
    const [hit] = (await res.json()) as { lat: string; lon: string }[];
    const result: LatLng | null = hit ? [Number(hit.lat), Number(hit.lon)] : null;
    if (result && result.every(Number.isFinite)) {
      if (cache.size > 1000) cache.clear();
      cache.set(key, result);
      return result;
    }
    cache.set(key, null);
    return null;
  } catch {
    return null; // network issues never block saving an order
  }
}
