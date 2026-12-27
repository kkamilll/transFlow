import { resource } from '@/lib/server/http';

export const POST = resource('invoices', 'POST');
export const PUT = resource('invoices', 'PUT');
export const DELETE = resource('invoices', 'DELETE');
