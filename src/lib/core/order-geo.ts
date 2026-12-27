import type { TransportOrder } from '@/types/fleet';
import { geocode } from './geo';
import { getRoute } from './routing';

type Places = { loadingPlace: string; unloadingPlace: string };
export type Geo = Pick<TransportOrder, 'loadingCoords' | 'unloadingCoords' | 'route'>;

/**
 * Coordinates and road route for an order. Reuses the stored result when the places
 * didn't change, so external services are called once per route, not on every save.
 */
export async function resolveGeo(input: Places, existing?: TransportOrder): Promise<Geo> {
  if (existing?.route && existing.loadingPlace === input.loadingPlace && existing.unloadingPlace === input.unloadingPlace) {
    return { loadingCoords: existing.loadingCoords, unloadingCoords: existing.unloadingCoords, route: existing.route };
  }
  const [loadingCoords, unloadingCoords] = await Promise.all([geocode(input.loadingPlace), geocode(input.unloadingPlace)]);
  const route = loadingCoords && unloadingCoords ? await getRoute(loadingCoords, unloadingCoords) : null;
  return { loadingCoords, unloadingCoords, route };
}
