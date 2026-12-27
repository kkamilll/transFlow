import { resource } from '@/lib/server/http';

export const POST = resource('vehicles', 'POST');
export const PUT = resource('vehicles', 'PUT');
export const DELETE = resource('vehicles', 'DELETE');
