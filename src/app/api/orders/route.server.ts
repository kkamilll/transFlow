import { resource } from '@/lib/server/http';

export const POST = resource('orders', 'POST');
export const PUT = resource('orders', 'PUT');
export const DELETE = resource('orders', 'DELETE');
