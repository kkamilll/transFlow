import { resolveGeo } from '../core/order-geo';
import { getDatabase, mutate } from './db';

let lastBackfill = 0;

/**
 * Fills in routes for older orders (a few at a time, at most once a minute).
 * `route === undefined` means "never tried"; a failed attempt stores null and is retried
 * when the order is saved again.
 */
export async function backfillRoutes() {
  if (Date.now() - lastBackfill < 60_000) return;
  lastBackfill = Date.now();
  try {
    const todo = (await getDatabase()).orders.filter((o) => o.route === undefined && o.status !== 'settled').slice(0, 5);
    if (!todo.length) return;
    const results = await Promise.all(todo.map(async (o) => ({ o, geo: await resolveGeo(o) })));
    await mutate((db) => {
      for (const { o, geo } of results) {
        const fresh = db.orders.find((x) => x.id === o.id);
        // only apply if the order wasn't edited in the meantime
        if (fresh?.loadingPlace === o.loadingPlace && fresh.unloadingPlace === o.unloadingPlace) Object.assign(fresh, geo);
      }
    });
  } catch (err) {
    console.error('[routes] backfill failed', err);
  }
}
