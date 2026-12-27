import { after, type NextRequest } from 'next/server';
import { resource } from '@/lib/server/http';
import { backfillRoutes } from '@/lib/server/route-backfill';

const getData = resource('data', 'GET');

export async function GET(req: NextRequest) {
  const res = await getData(req);
  if (res.ok) after(backfillRoutes); // road routes for older orders
  return res;
}
